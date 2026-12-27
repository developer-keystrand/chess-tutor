// The tutor: decides what comes next. No screen code, so it can be tested on its own.
import { Chess } from "./lib/chess.js";
import { choosePuzzles, lapEnd, taskAt } from "./path.js";

export const MAX_WRONG = 3;

const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/**
 * progress: the saved object, changed in place. save: called after every change.
 */
export function createTutor({ puzzles, progress, save = () => {}, now = Date.now, random = Math.random }) {
  const byId = new Map();
  for (const list of Object.values(puzzles)) for (const p of list) byId.set(p[0], p);

  let task = null;   // the open task
  let drill = null;  // its saved state: { queue, total, clean, seen, wrong, hint }
  let chess = null;  // the current puzzle's position
  let line = [];     // moves still to play, his move first
  let phase = "idle"; // solving | solved | shown | finished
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

  function open(index) {
    if (!Number.isInteger(index) || index < 0 || index > progress.completed.length) throw new Error("That task is locked");
    task = taskAt(index);
    if (task.type === "lesson") { phase = "idle"; return; }
    drill = progress.drills[index];
    if (!drill || !drill.queue.every((id) => byId.has(id))) {
      const lastUsed = new Map(progress.attempts.map((a) => [a.puzzle, a.at]));
      const queue = choosePuzzles(task, puzzles, lastUsed, random);
      drill = progress.drills[index] = { queue, total: queue.length, clean: 0, seen: [], wrong: 0, hint: false };
      save();
    }
    setUp();
  }

  /** Record the attempt and update the queue. Saved at once, so closing the app can't undo it. */
  function finishPuzzle(shown) {
    const id = drill.queue.shift();
    const firstTime = !drill.seen.includes(id);
    const clean = !shown && drill.wrong === 0 && !drill.hint;
    progress.attempts.push({
      puzzle: id, tactic: task.tactic.id, rating: byId.get(id)[3], at: now(),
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
      delete progress.drills[task.index];
      const result = { clean: drill.clean, total: drill.total, at: now() };
      const before = progress.completed[task.index];
      if (!before || result.clean >= before.clean) progress.completed[task.index] = result;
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
    progress.completed[task.index] = { lesson: true, at: now() };
    save();
  }

  return {
    open, move, hint, next, finishLesson,
    legalMoves: (square) => (phase === "solving" ? chess.moves({ square, verbose: true }) : []),
    get phase() { return phase; },
    get task() { return task; },
    get start() { return start; },
    get fen() { return chess.fen(); },
    get inCheck() { return chess.inCheck(); },
    get side() { return new Chess(start.fen).turn() === "w" ? "b" : "w"; },
    get returning() { return phase === "solving" && drill.seen.includes(drill.queue[0]); },
    get drill() { return { done: drill.total - drill.queue.length, total: drill.total, clean: drill.clean }; },
    /** The path so far, plus enough locked tasks to show what's ahead. */
    path() {
      const current = progress.completed.length;
      const end = lapEnd(taskAt(current).lap + 1);
      return Array.from({ length: end }, (_, i) => ({
        ...taskAt(i),
        state: i < current ? "done" : i === current ? "current" : "locked",
        result: progress.completed[i],
        started: Boolean(progress.drills[i]),
      }));
    },
  };
}
