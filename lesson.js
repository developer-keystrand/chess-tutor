// Steps through one lesson. No screen code.
import { Chess } from "./lib/chess.js";

const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

export function createLesson(steps) {
  let index = -1, chess = null, before = "", waiting = false;

  /** Go to the next step. Returns false when the lesson is over. */
  function next() {
    if (waiting) return true;
    if (index === steps.length - 1) return false;
    const step = steps[++index];
    if (step.fen) chess = new Chess(step.fen);
    before = chess.fen();
    if (step.play) chess.move(toMove(step.play));
    waiting = Boolean(step.ask);
    return true;
  }
  next();

  return {
    next,
    /** Returns { result }: illegal | wrong | right. */
    move(uci) {
      if (!waiting) return { result: "illegal" };
      try { chess.move(toMove(uci)); } catch { return { result: "illegal" }; }
      if (!steps[index].ask.includes(uci)) {
        chess.undo();
        return { result: "wrong" };
      }
      waiting = false;
      return { result: "right" };
    },
    legalMoves: (square) => (waiting ? chess.moves({ square, verbose: true }) : []),
    get step() { return steps[index]; },
    get before() { return before; }, // the position before this step's move
    get waiting() { return waiting; },
    get fen() { return chess.fen(); },
    get inCheck() { return chess.inCheck(); },
    get done() { return index; },
    get total() { return steps.length; },
  };
}
