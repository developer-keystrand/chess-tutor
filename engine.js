// Talks to the Stockfish engine, which runs in the background so the board stays responsive.
// It is downloaded the first time it's needed and kept apart from the app's own files,
// so a new version of the app doesn't download it again. For a new engine, change the name of the cache.
const CACHE = "chess-tutor-engine-19.0.2";
const FILES = ["engine/stockfish-19-lite-single.js", "engine/stockfish-19-lite-single.wasm"];
const TIMEOUT = 15_000;

/** Download the engine unless this phone already has it. */
async function keepOffline() {
  // An older engine goes first: its files can have the same names, and sw.js would hand them back.
  const old = (await caches.keys()).filter((k) => k.startsWith("chess-tutor-engine-") && k !== CACHE);
  await Promise.all(old.map((k) => caches.delete(k)));
  const cache = await caches.open(CACHE);
  const have = await Promise.all(FILES.map((f) => cache.match(f)));
  if (!have.every(Boolean)) await cache.addAll(FILES);
}

export async function startEngine() {
  // If it can't be kept, perhaps because the phone is full, it can still run while online.
  await keepOffline().catch(() => {});
  return connect(new Worker(FILES[0]));
}

/** One scale for every score, in hundredths of a pawn. A forced mate beats any amount of material. */
export function toScore(kind, value) {
  if (kind === "mate") return value > 0 ? 3000 - 10 * value : -3000 - 10 * value;
  const size = Math.abs(value);
  return Math.sign(value) * (size <= 1000 ? size : Math.min(2000, 1000 + (size - 1000) / 4));
}

/** worker: anything with postMessage, onmessage, onerror and terminate that speaks UCI, the engine's language. */
export async function connect(worker) {
  let onLine = () => {}, fail = () => {};
  worker.onmessage = (e) => onLine(String(e.data));
  worker.onerror = () => fail(new Error("The engine stopped"));

  /** Send commands and pass each line back to read until it returns something. */
  const ask = (commands, read) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error("The engine didn't answer")), TIMEOUT);
    fail = (error) => { clearTimeout(timer); worker.terminate(); reject(error); };
    onLine = (line) => {
      const answer = read(line);
      if (answer === undefined) return;
      clearTimeout(timer);
      resolve(answer);
    };
    for (const c of commands) worker.postMessage(c);
  });
  const ready = (line) => (line === "readyok" ? true : undefined);

  // Score every legal move, not only the best one.
  await ask(["uci", "setoption name MultiPV value 256", "isready"], ready);

  let last = Promise.resolve(); // one question at a time
  return {
    /** Every legal move after these moves from the start, as [{ move, score }]. */
    score(moves, depth) {
      const scores = new Map();
      const next = last.then(() => ask(
        [`position startpos${moves.length ? ` moves ${moves.join(" ")}` : ""}`, `go depth ${depth} movetime 1000`],
        (line) => {
          const [, kind, value, move] = line.match(/ multipv \d+ score (cp|mate) (-?\d+) .*? pv (\S+)/) ?? [];
          if (move) scores.set(move, toScore(kind, Number(value)));
          return line.startsWith("bestmove") ? [...scores].map(([move, score]) => ({ move, score })) : undefined;
        },
      ));
      last = next;
      return next;
    },
  };
}
