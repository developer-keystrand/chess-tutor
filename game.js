// A game against the computer: the rules, whose turn it is and how it ended. No screen code.
import { Chess } from "./lib/chess.js";
import { LEVELS } from "./opponent.js";

export const GAME_KEY = "chess-tutor-game";

const WORTH = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 };

const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Start a game, or carry on a saved one. level: its place in LEVELS. side: the learner's colour, "w" or "b". */
export function createGame({ level, side, moves = [], resigned = false }) {
  const chess = new Chess();
  const played = [];
  const captures = { w: [], b: [] }; // the pieces each side has taken
  let gaveUp = false;

  /** Play a move for whoever's turn it is. Returns false if it isn't legal. */
  function move(uci) {
    if (result()) return false;
    let done;
    try { done = chess.move(toMove(uci)); } catch { return false; }
    played.push(uci);
    if (done.captured) captures[done.color].push(done.captured);
    return true;
  }

  /** Null while the game is on, then { outcome: won | lost | drawn, reason }. */
  function result() {
    if (gaveUp) return { outcome: "lost", reason: "resigned" };
    if (chess.isCheckmate()) return { outcome: chess.turn() === side ? "lost" : "won", reason: "checkmate" };
    const reason = chess.isStalemate() ? "stalemate"
      : chess.isInsufficientMaterial() ? "material"
      : chess.isThreefoldRepetition() ? "repetition"
      : chess.isDrawByFiftyMoves() ? "fifty" : null;
    return reason && { outcome: "drawn", reason };
  }

  /** Pieces taken and lost by the learner, most valuable first, and their lead in points on the board. */
  function score() {
    const sorted = (list) => Object.keys(WORTH).flatMap((type) => list.filter((t) => t === type));
    const lead = chess.board().flat().reduce((sum, p) => sum + (p ? WORTH[p.type] * (p.color === side ? 1 : -1) : 0), 0);
    return { taken: sorted(captures[side]), lost: sorted(captures[side === "w" ? "b" : "w"]), lead };
  }

  for (const m of moves) if (!move(m)) throw new Error(`Illegal move in a saved game: ${m}`);
  gaveUp = resigned;

  return {
    move,
    resign() { if (!result()) gaveUp = true; },
    legalMoves: (square) => (!result() && chess.turn() === side ? chess.moves({ square, verbose: true }) : []),
    get result() { return result(); },
    get score() { return score(); },
    get yourTurn() { return !result() && chess.turn() === side; },
    get fen() { return chess.fen(); },
    get inCheck() { return chess.inCheck(); },
    get level() { return level; },
    get side() { return side; },
    get moves() { return [...played]; },
    get saved() { return { format: 1, level, side, moves: [...played], resigned: gaveUp }; },
  };
}

export const saveGame = (storage, game) => storage.setItem(GAME_KEY, JSON.stringify(game.saved));

/** The last game, finished or not. Null if there isn't one that can be read. */
export function loadGame(storage) {
  try {
    const g = JSON.parse(storage.getItem(GAME_KEY));
    if (g?.format !== 1 || !LEVELS[g.level] || !["w", "b"].includes(g.side)) return null;
    return createGame(g);
  } catch {
    return null;
  }
}
