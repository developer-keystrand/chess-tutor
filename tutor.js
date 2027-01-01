// The tutor: decides what comes next. No screen code, so it can be tested on its own.
import { Chess } from "./lib/chess.js";
import { record } from "./activity.js";
import { choosePuzzles, pickNext, tacticOf, upcoming } from "./path.js";

export const MAX_WRONG = 3;

const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/**
 * progress: the saved object, changed in place. save: called after every change.
 */
export function createTutor({ puzzles, progress, save = () => {}, now = Date.now, random = Math.random }) {
  const byId = new Map();
  const tacticOfPuzzle = new Map();
  for (const [tactic, list] of Object.entries(puzzles)) {
    for (const p of list) { byId.set(p[0], p); tacticOfPuzzle.set(p[0], tactic); }
  }
  const choose = () => { progress.current ??= pickNext(progress.completed, progress.attempts); };
  choose();

  let index = -1;    // the open task's place on the path
  let task = null;   // the open task
  let drill = null;  // its saved state: { queue, total, clean, seen, wrong, hint }
  let chess = null;  // the current puzzle's position
  let line = [];     // moves still to play, his move first
  let phase = "idle"; // solving | solved | shown | finished
  let solvedTactic = null; // what the last finished puzzle was
  let start = null;  // { fen, move }: the position before the opponent's first move

  function setUp() {
    const [, fen, moves] = byId.get(drill.queue[0]);
    const [first, ...rest] = moves.split(" ");
    chess = new Chess(fen);
    chess.move(toMove(first));
    start = { fen, move: first };
    line = rest;
    phase = "solving";
  }

  function open(place) {
    if (!Number.isInteger(place) || place < 0 || place > progress.completed.length) throw new Error("That task is locked");
    index = place;
    task = index < progress.completed.length ? progress.completed[index] : progress.current;
    if (task.type === "lesson") { phase = "idle"; return; }
    drill = progress.drills[index];
    if (!drill || !drill.queue.every((id) => byId.has(id))) {
      const lastUsed = new Map(progress.attempts.map((a) => [a.puzzle, a.at]));
      const queue = choosePuzzles(task, { puzzles, lastUsed, learned: learned(), random });
      drill = progress.drills[index] = { queue, total: queue.length, clean: 0, seen: [], wrong: 0, hint: false };
      save();
    }
    setUp();
  }

  /** Tactics he has drilled at least once: what a mixed review can draw on. */
  const learned = () => [...new Set(progress.completed.filter((t) => t.type === "drill").map((t) => t.tactic))];

  /** Log a finished task, keep its result, and when it was the current one, decide what comes next. */
  function finishTask(result) {
    const before = progress.completed[index];
    const { type, tactic, part, lap } = task;
    const { at, ...solved } = result;
    record(progress.log, {
      type, ...(type === "mixed" ? { part } : { tactic }), lap, ...solved,
      ...(before && !before.missed && { replay: true }), // a lesson he went past isn't a replay
    }, at);
    if (!before) {
      progress.completed.push({ ...task, ...result });
      progress.current = null;
      choose();
    } else if (before.type === "lesson" || result.clean >= before.clean) {
      const { missed, ...rest } = before;
      progress.completed[index] = { ...rest, ...result };
    }
  }

  /** Record the attempt and update the queue. Saved at once, so closing the app can't undo it. */
  function finishPuzzle(shown) {
    const id = drill.queue.shift();
    solvedTactic = tacticOfPuzzle.get(id);
    const firstTime = !drill.seen.includes(id);
    const clean = !shown && drill.wrong === 0 && !drill.hint;
    progress.attempts.push({
      puzzle: id, tactic: tacticOfPuzzle.get(id), rating: byId.get(id)[3], at: now(),
      wrong: drill.wrong, hint: drill.hint, shown, firstTime,
    });
    if (firstTime) {
      drill.seen.push(id);
      if (clean) drill.clean++;
    }
    // First time round only a clean solve counts; when it returns, solving it at all is enough.
    const again = firstTime ? !clean : shown;
    if (again) drill.queue.push(id);
    drill.wrong = 0;
    drill.hint = false;
    phase = shown ? "shown" : "solved";
    if (drill.queue.length === 0) {
      delete progress.drills[index];
      finishTask({ clean: drill.clean, total: drill.total, at: now() });
    }
    save();
    return again;
  }

  /**
   * Play his move. Returns { result }:
   * illegal | correct (with reply) | solved (again: it will come back) | wrong | shown (with solution, the moves to play out).
   */
  function move(uci) {
    if (phase !== "solving") return { result: "illegal" };
    try { chess.move(toMove(uci)); } catch { return { result: "illegal" }; }
    if (uci === line[0] || chess.isCheckmate()) {
      const reply = uci === line[0] ? line[1] : undefined;
      if (!reply) {
        const again = finishPuzzle(false);
        return { result: "solved", again };
      }
      chess.move(toMove(reply));
      line = line.slice(2);
      return { result: "correct", reply };
    }
    chess.undo();
    drill.wrong++;
    if (drill.wrong < MAX_WRONG) {
      save();
      return { result: "wrong", left: MAX_WRONG - drill.wrong };
    }
    const solution = line;
    for (const m of solution) chess.move(toMove(m));
    finishPuzzle(true);
    return { result: "shown", solution };
  }

  /** The square of the piece to move. Using a hint means the puzzle will come back. */
  function hint() {
    if (phase !== "solving") return null;
    drill.hint = true;
    save();
    return line[0].slice(0, 2);
  }

  /** Go on to the next puzzle. Returns false when the drill is finished. */
  function next() {
    if (phase !== "solved" && phase !== "shown") return phase !== "finished";
    if (drill.queue.length === 0) { phase = "finished"; return false; }
    setUp();
    return true;
  }

  function finishLesson() {
    finishTask({ at: now() });
    save();
  }

  return {
    open, move, hint, next, finishLesson,
    legalMoves: (square) => (phase === "solving" ? chess.moves({ square, verbose: true }) : []),
    get phase() { return phase; },
    get task() { return { ...task, index }; },
    /** The tactic of the puzzle just finished, to reveal in a mixed review. */
    get solvedTactic() { return tacticOf({ tactic: solvedTactic }); },
    get start() { return start; },
    get fen() { return chess.fen(); },
    get inCheck() { return chess.inCheck(); },
    get side() { return new Chess(start.fen).turn() === "w" ? "b" : "w"; },
    get returning() { return phase === "solving" && drill.seen.includes(drill.queue[0]); },
    get drill() { return { done: drill.total - drill.queue.length, total: drill.total, clean: drill.clean }; },
    /** The path so far, plus enough locked tasks to show what's ahead. */
    path() {
      const { completed, current, drills } = progress;
      const ahead = upcoming([...completed, current]).map((t) => ({ ...t, state: "locked" }));
      return [...completed.map((t) => ({ ...t, state: "done" })), { ...current, state: "current" }, ...ahead]
        .map((t, i) => ({ ...t, index: i, started: Boolean(drills[i]) }));
    },
  };
}
