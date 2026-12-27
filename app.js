// The screens: connects the tutor to the page.
import puzzles from "./puzzles.js";
import { createBoard } from "./board.js";
import { loadProgress, parseProgress, saveProgress } from "./progress.js";
import { createTutor } from "./tutor.js";

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const SLIDE = 260, PAUSE = 450;

const progress = loadProgress(localStorage);
const tutor = createTutor({ puzzles, progress, save });
const board = createBoard($("board"), { legalMoves: tutor.legalMoves, onMove });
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
  for (const s of ["path", "drill", "summary"]) $(`${s}Screen`).hidden = s !== name;
  scrollTo(0, 0);
}

// --- Path ---

const ICONS = {
  mateIn1: "wK", fork: "wN", pin: "wB", skewer: "wR", discoveredAttack: "wP", backRankMate: "bR", mateIn2: "wQ",
};

function showPath() {
  showScreen("path");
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
    button.className = `task ${task.state}`;
    button.disabled = task.state === "locked";
    const icon = document.createElement("img");
    icon.src = `pieces/${ICONS[task.tactic.id]}.svg`;
    icon.alt = "";
    const text = document.createElement("span");
    const name = document.createElement("b");
    name.textContent = task.tactic.name;
    const note = document.createElement("small");
    note.textContent = task.state === "locked" ? "Locked"
      : task.started ? "Carry on"
      : task.state === "current" ? "Start"
      : `${task.result.clean} of ${task.result.total} first time`;
    text.append(name, note);
    button.append(icon, text);
    button.addEventListener("click", () => openTask(task.index));
    item.append(button);
    section.append(item);
  }
  list.querySelector(".current").scrollIntoView({ block: "center" });
}

// --- Drill ---

function openTask(index) {
  tutor.open(index);
  if (!history.state?.inTask) history.pushState({ inTask: true }, "");
  $("tacticName").textContent = tutor.task.tactic.name;
  $("tacticAbout").textContent = tutor.task.tactic.about;
  showScreen("drill");
  showPuzzle();
}

function feedback(text, kind = "") {
  $("feedback").textContent = text;
  $("feedback").className = kind;
}

function showCount() {
  const { done, total } = tutor.drill;
  $("bar").firstElementChild.style.width = `${(done / total) * 100}%`;
  $("bar").setAttribute("aria-valuemax", total);
  $("bar").setAttribute("aria-valuenow", done);
  $("count").textContent = `${done}/${total}`;
}

const markCheck = () => {
  const turn = tutor.fen.split(" ")[1];
  board.mark("check", tutor.inCheck ? [board.kingSquare(turn)] : []);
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

async function onMove(from, to) {
  const mine = run;
  let promotion = "";
  if (tutor.legalMoves(from).some((m) => m.to === to && m.promotion)) {
    promotion = await askPromotion();
    if (!promotion || mine !== run) return;
  }
  const uci = from + to + promotion;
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
    feedback("You'll see this one again at the end.", "bad");
    done();
    return;
  }

  board.play(uci);
  board.mark("check", []);
  if (answer.result === "solved") {
    board.mark("right", [to]);
    markCheck();
    feedback(answer.again ? "Correct! You'll see this one again at the end." : "Correct!", "good");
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

function askPromotion() {
  const dialog = $("promotion");
  return new Promise((choose) => {
    dialog.replaceChildren(...[["q", "Queen"], ["r", "Rook"], ["b", "Bishop"], ["n", "Knight"]].map(([type, name]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", name);
      const img = document.createElement("img");
      img.src = `pieces/${tutor.side}${type.toUpperCase()}.svg`;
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
  board.hint(tutor.hint());
  feedback("Move this piece.");
});
$("continue").addEventListener("click", () => {
  for (const name of ["right", "check"]) board.mark(name, []);
  if (tutor.next()) showPuzzle();
  else showSummary();
});
$("close").addEventListener("click", () => history.back());

// --- Summary ---

function showSummary() {
  const { clean, total } = tutor.drill;
  $("summaryTactic").textContent = tutor.task.tactic.name;
  $("summaryTitle").textContent = clean === total ? "Perfect drill" : "Drill complete";
  $("score").textContent = `${clean}/${total}`;
  $("summaryText").textContent = clean === total
    ? "You solved every puzzle first time, with no hints."
    : "solved first time, with no hints. You got the rest when they came back.";
  showScreen("summary");
}
$("toPath").addEventListener("click", () => history.back());
$("nextTask").addEventListener("click", () => openTask(progress.completed.length));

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
  Object.assign(progress, incoming);
  save();
  resetMenu();
  $("menu").close();
  showPath();
});

// The phone's back button returns to the path.
history.replaceState(null, "");
addEventListener("popstate", showPath);
showPath();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then((reg) => reg.update()).catch(() => {});
}
