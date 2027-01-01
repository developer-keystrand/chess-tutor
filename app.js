// The screens: connects the tutor to the page.
import { dayOf, record, statsOf } from "./activity.js";
import puzzles from "./puzzles.js";
import { createBoard } from "./board.js";
import { createGameScreen } from "./gameScreen.js";
import { createLesson } from "./lesson.js";
import lessons from "./lessons.js";
import { loadProgress, parseProgress, saveProgress } from "./progress.js";
import { tacticOf } from "./path.js";
import { createTutor } from "./tutor.js";
import version from "./version.js";

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const SLIDE = 260, PAUSE = 450;

const progress = loadProgress(localStorage);
const tutor = createTutor({ puzzles, progress, save });
const board = createBoard($("board"), {
  legalMoves: (square) => (lesson ?? tutor).legalMoves(square),
  onMove: (from, to) => (lesson ? onLessonMove : onMove)(from, to),
});
const gameScreen = createGameScreen({
  showScreen, askPromotion,
  onFinish(game) {
    record(progress.log, { type: "game", ...game }, Date.now());
    save();
    return earned();
  },
});
let lesson = null; // the open lesson, or null in a drill
let run = 0; // goes up whenever the board changes, so old animations stop

function save() {
  try {
    saveProgress(localStorage, progress);
  } catch {
    feedback("Your progress couldn't be saved. This phone may be out of space.", "bad");
  }
}

function showScreen(name) {
  run++;
  for (const s of ["path", "drill", "summary", "progress", "setup", "game"]) $(`${s}Screen`).hidden = s !== name;
  scrollTo(0, 0);
}

// --- Path ---

const ICONS = {
  mateIn1: "wK", fork: "wN", pin: "wB", skewer: "wR", discoveredAttack: "wP", backRankMate: "bR", mateIn2: "wQ",
  trappedPiece: "bN", capturingDefender: "bB", deflection: "bQ", promotion: "bP",
};
const LABELS = { lesson: "Lesson", drill: "Drill", extra: "Extra practice" };

const title = (task) => (task.type === "mixed" ? "Mixed review" : `${LABELS[task.type]}: ${tacticOf(task).name.toLowerCase()}`);
const about = (task) => (task.type === "mixed" ? "A mix of the tactics you've learned. Work out which one fits each position."
  : task.type === "extra" ? `You've missed a few of these lately. ${tacticOf(task).about}`
  : tacticOf(task).about);

function showPath() {
  gameScreen.leave();
  showScreen("path");
  showStats();
  $("playComputer").textContent = gameScreen.unfinished ? "Resume game" : "Play game";
  const list = $("path");
  list.replaceChildren();
  let lap = 0, section;
  for (const task of tutor.path()) {
    if (task.lap !== lap) {
      lap = task.lap;
      const heading = document.createElement("h2");
      heading.textContent = `Lap ${lap}`;
      section = document.createElement("ol");
      list.append(heading, section);
    }
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = `task ${task.type} ${task.state}`;
    button.disabled = task.state === "locked";
    const icon = document.createElement("img");
    icon.src = `pieces/${task.type === "mixed" ? "wK" : ICONS[task.tactic]}.svg`;
    icon.alt = "";
    const text = document.createElement("span");
    const name = document.createElement("b");
    name.textContent = title(task);
    const note = document.createElement("small");
    note.textContent = task.state === "locked" ? "Locked"
      : task.started ? "Carry on"
      : task.state === "current" ? "Start"
      : task.type === "lesson" ? (task.missed ? "New lesson" : "Done")
      : `${task.clean} of ${task.total} first time`;
    text.append(name, note);
    button.append(icon, text);
    button.addEventListener("click", () => openTask(task.index));
    item.append(button);
    section.append(item);
  }
  list.querySelector(".current").scrollIntoView({ block: "center" });
}

// --- Points, streak and weekly stats ---

const stats = () => statsOf(progress.log, dayOf(Date.now()));
const many = (n, one, more = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : more}`;
const streakText = (n) => (n ? `${n}-day streak` : "No streak yet");

/** What the last finished activity earned. */
function earned() {
  const { points, replay } = progress.log.at(-1);
  return `+${many(points, "point")}${replay ? " (half for a replay)" : ""} · ${streakText(stats().streak)}`;
}

function showStats() {
  const s = stats();
  $("statsStreak").textContent = streakText(s.streak);
  $("statsPoints").textContent = many(s.points, "point");

  $("streakNow").textContent = many(s.streak, "day");
  $("streakToday").textContent = s.playedToday ? "Done for today."
    : !s.streak ? "Finish one activity today to start a streak."
    : s.canMissToday ? "Finish one activity today to add to it."
    : "You've missed a day this week. Finish one activity today to keep your streak.";
  $("streakLongest").textContent = `Longest: ${many(s.longest, "day")}`;

  $("week").replaceChildren(...s.week.days.map(({ played, missed, today }, i) => {
    const item = document.createElement("li");
    item.className = [played && "played", today && "today"].filter(Boolean).join(" ");
    const name = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i];
    item.setAttribute("aria-label", `${name}${today ? ", today" : ""}${played ? ": done" : missed ? ": missed" : ""}`);
    const mark = document.createElement("i");
    mark.textContent = played ? "✓" : missed ? "–" : "";
    item.append(name.slice(0, 2), mark);
    return item;
  }));
  const totals = (t) => `${many(t.activities, "activity", "activities")}, ${many(t.points, "point")}`;
  $("weekTotals").textContent = totals(s.week);
  $("weekBest").textContent = !s.best ? "Your first week. Next week you can try to beat it."
    : s.week.activities > s.best.activities ? `Your best week yet. Before this: ${totals(s.best)}`
    : `Best week to beat: ${totals(s.best)}`;
  $("pointsTotal").textContent = s.points.toLocaleString("en");
}
$("stats").addEventListener("click", () => { leavePath(); showStats(); showScreen("progress"); });
// The day may have changed while the app was in the background.
document.addEventListener("visibilitychange", () => { if (!document.hidden) showStats(); });

// --- Drill ---

/** Lets the phone's back button return to the path. */
function leavePath() {
  if (!history.state?.inTask) history.pushState({ inTask: true }, "");
}

function openTask(index) {
  tutor.open(index);
  leavePath();
  $("tacticName").textContent = title(tutor.task);
  const isLesson = tutor.task.type === "lesson";
  lesson = isLesson ? createLesson(lessons[tutor.task.tactic]) : null;
  $("drillScreen").classList.toggle("lesson", isLesson);
  $("turn").hidden = isLesson;
  board.mark("right", []);
  board.mark("mark", []);
  showScreen("drill");
  if (isLesson) { showStep(); return; }
  $("tacticAbout").textContent = about(tutor.task);
  showPuzzle();
}

function feedback(text, kind = "") {
  $("feedback").textContent = text;
  $("feedback").className = kind;
}

function showCount(done = tutor.drill.done, total = tutor.drill.total) {
  $("bar").firstElementChild.style.width = `${(done / total) * 100}%`;
  $("bar").setAttribute("aria-valuemax", total);
  $("bar").setAttribute("aria-valuenow", done);
  $("count").textContent = `${done}/${total}`;
}

const markCheck = (position = tutor) => {
  const turn = position.fen.split(" ")[1];
  board.mark("check", position.inCheck ? [board.kingSquare(turn)] : []);
};

async function showPuzzle() {
  const mine = ++run;
  showCount();
  $("continue").hidden = true;
  $("hint").hidden = false;
  $("hint").disabled = true;
  feedback(tutor.returning ? "This one's back for another go." : "");
  $("turn").textContent = `You play ${tutor.side === "w" ? "White" : "Black"}`;
  board.enable(false);
  board.show(tutor.start.fen, tutor.side);
  await wait(PAUSE);
  if (mine !== run) return;
  board.play(tutor.start.move);
  await wait(SLIDE);
  if (mine !== run) return;
  yourTurn();
}

function yourTurn() {
  markCheck();
  $("hint").disabled = false;
  board.enable(true);
}

/** In a mixed review, say which tactic it was once the puzzle is over. */
const reveal = () => (tutor.task.type === "mixed" ? `Tactic: ${tutor.solvedTactic.name.toLowerCase()}. ` : "");

/** His move, once he has chosen a piece for a promoting pawn. Null if he backs out. */
async function fullMove(from, to) {
  const mine = run;
  if (!(lesson ?? tutor).legalMoves(from).some((m) => m.to === to && m.promotion)) return from + to;
  const piece = await askPromotion(lesson ? "w" : tutor.side);
  return piece && mine === run ? from + to + piece : null;
}

async function onMove(from, to) {
  const uci = await fullMove(from, to);
  if (!uci) return;
  const answer = tutor.move(uci);
  if (answer.result === "illegal") return;
  run++;
  const now = run;
  const stopped = () => now !== run;
  board.enable(false);
  $("hint").disabled = true;

  if (answer.result === "wrong" || answer.result === "shown") {
    board.mark("wrong", [from, to]);
    feedback(answer.result === "wrong"
      ? `Not that one. ${answer.left === 1 ? "1 try" : `${answer.left} tries`} left.`
      : "Not that one. Here's the solution.", "bad");
    await wait(PAUSE + SLIDE);
    if (stopped()) return;
    board.mark("wrong", []);
    if (answer.result === "wrong") { yourTurn(); return; }
    for (const m of answer.solution) {
      board.play(m);
      await wait(SLIDE + PAUSE);
      if (stopped()) return;
    }
    markCheck();
    feedback(`${reveal()}You'll see this one again at the end.`, "bad");
    done();
    return;
  }

  board.play(uci);
  board.mark("check", []);
  if (answer.result === "solved") {
    board.mark("right", [to]);
    markCheck();
    feedback(`Correct! ${reveal()}${answer.again ? "You'll see this one again at the end." : ""}`, "good");
    done();
    return;
  }
  feedback("Good move. Keep going.", "good");
  await wait(PAUSE);
  if (stopped()) return;
  board.play(answer.reply);
  await wait(SLIDE);
  if (stopped()) return;
  yourTurn();
}

function done() {
  showCount();
  $("hint").hidden = true;
  $("continue").hidden = false;
}

// --- Lesson ---

async function showStep() {
  const mine = ++run;
  const { step } = lesson;
  showCount(lesson.done, lesson.total);
  feedback("");
  $("tacticAbout").textContent = step.text;
  $("continue").hidden = lesson.waiting;
  $("hint").hidden = !lesson.waiting;
  $("hint").disabled = true;
  board.enable(false);
  for (const name of ["right", "check", "mark"]) board.mark(name, []);
  if (step.fen) {
    board.show(lesson.before, "w");
    board.mark("last", []);
  }
  if (step.play) {
    await wait(PAUSE);
    if (mine !== run) return;
    board.play(step.play);
    await wait(SLIDE);
    if (mine !== run) return;
  }
  board.mark("mark", step.marks ?? []);
  markCheck(lesson);
  if (lesson.waiting) {
    $("hint").disabled = false;
    board.enable(true);
  }
}

async function onLessonMove(from, to) {
  const uci = await fullMove(from, to);
  if (!uci) return;
  const { result } = lesson.move(uci);
  if (result === "illegal") return;
  const mine = ++run;
  if (result === "wrong") {
    board.enable(false);
    board.mark("wrong", [from, to]);
    feedback("Not that one. Try again.", "bad");
    await wait(PAUSE + SLIDE);
    if (mine !== run) return;
    board.mark("wrong", []);
    board.enable(true);
    return;
  }
  board.enable(false);
  board.play(uci);
  board.mark("mark", []);
  board.mark("right", [to]);
  markCheck(lesson);
  feedback(lesson.step.right, "good");
  showCount(lesson.done + 1, lesson.total);
  $("hint").hidden = true;
  $("continue").hidden = false;
}

function askPromotion(side) {
  const dialog = $("promotion");
  return new Promise((choose) => {
    dialog.replaceChildren(...[["q", "Queen"], ["r", "Rook"], ["b", "Bishop"], ["n", "Knight"]].map(([type, name]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", name);
      const img = document.createElement("img");
      img.src = `pieces/${side}${type.toUpperCase()}.svg`;
      img.alt = "";
      button.append(img);
      button.addEventListener("click", () => dialog.close(type));
      return button;
    }));
    dialog.returnValue = "";
    dialog.addEventListener("close", () => choose(dialog.returnValue), { once: true });
    dialog.showModal();
  });
}

$("hint").addEventListener("click", () => {
  board.hint(lesson ? lesson.step.ask[0].slice(0, 2) : tutor.hint());
  feedback("Move this piece.");
});
$("continue").addEventListener("click", () => {
  if (lesson) {
    if (lesson.next()) showStep();
    else { tutor.finishLesson(); showSummary(); }
    return;
  }
  for (const name of ["right", "check"]) board.mark(name, []);
  if (tutor.next()) showPuzzle();
  else showSummary();
});
for (const id of ["close", "closeProgress", "closeSetup", "closeGame"]) $(id).addEventListener("click", () => history.back());
$("playComputer").addEventListener("click", () => { leavePath(); gameScreen.open(); });

// --- Summary ---

function showSummary() {
  $("earned").textContent = earned();
  $("score").hidden = Boolean(lesson);
  if (lesson) {
    $("summaryTactic").textContent = title(tutor.task);
    $("summaryTitle").textContent = "Lesson done";
    $("summaryText").textContent = "Next, practise it with real puzzles.";
    showScreen("summary");
    return;
  }
  const { clean, total } = tutor.drill;
  $("summaryTactic").textContent = title(tutor.task);
  $("summaryTitle").textContent = clean === total ? "Perfect drill" : "Drill complete";
  $("score").textContent = `${clean}/${total}`;
  $("summaryText").textContent = clean === total
    ? "You solved every puzzle first time, with no hints."
    : "solved first time, with no hints. You got the rest when they came back.";
  showScreen("summary");
}
$("toPath").addEventListener("click", () => history.back());
$("nextTask").addEventListener("click", () => openTask(progress.completed.length));

// --- Settings ---

const COLOUR_KEY = "chess-tutor-board";
const colours = [...document.querySelectorAll('input[name="boardColour"]')];
function showColour(name) {
  const input = colours.find((c) => c.value === name) ?? colours[0];
  input.checked = true;
  document.documentElement.dataset.board = input.value;
}
showColour(localStorage.getItem(COLOUR_KEY));
$("boardColours").addEventListener("change", (e) => {
  showColour(e.target.value);
  try { localStorage.setItem(COLOUR_KEY, e.target.value); } catch { /* it still applies until the app is closed */ }
});

// --- Backup ---

let incoming = null;
function resetMenu(message = "") {
  incoming = null;
  $("confirmImport").hidden = true;
  $("menuMessage").textContent = message;
}
$("menuButton").addEventListener("click", () => { resetMenu(); $("menu").showModal(); });
$("closeMenu").addEventListener("click", () => $("menu").close());
$("export").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(progress)], { type: "application/json" }));
  link.download = `chess-tutor-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  resetMenu("Backup saved to your downloads.");
});
$("import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async () => {
  const [file] = $("file").files;
  if (!file) return;
  const text = await file.text();
  $("file").value = "";
  try {
    const found = parseProgress(text);
    resetMenu(`This backup has ${found.completed.length} finished tasks. You have ${progress.completed.length} now. Restoring it replaces your progress.`);
    incoming = found;
    $("confirmImport").hidden = false;
  } catch (error) {
    resetMenu(error.message);
  }
});
$("confirmImport").addEventListener("click", () => {
  // Start afresh from the restored progress.
  saveProgress(localStorage, incoming);
  location.reload();
});

// The phone's back button returns to the path.
history.replaceState(null, "");
addEventListener("popstate", showPath);
showPath();

// --- Version and updates ---

$("version").textContent = `${version.date} (${version.id.slice(0, 6)})`;
$("update").addEventListener("click", () => location.reload());

if ("serviceWorker" in navigator) {
  const updating = Boolean(navigator.serviceWorker.controller); // false on the very first visit
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (updating) $("update").hidden = false; });
  navigator.serviceWorker.register("sw.js").then((reg) => {
    const check = () => reg.update().catch(() => {});
    check();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  }).catch(() => {});
}
