// The path: which task comes next, and which puzzles it uses.
// Finished tasks are kept in the order he did them. What's ahead is worked out from what isn't done yet,
// so tactics can be added and extra practice slipped in without disturbing saved progress.

export const TACTICS = [
  { id: "mateIn1", name: "Mate in one", about: "Find the single move that checkmates. Check every square the king could escape to." },
  { id: "fork", name: "Fork", about: "One piece attacks two or more targets at once. Your opponent can only save one." },
  { id: "pin", name: "Pin", about: "A piece can't move, or shouldn't, because something more valuable stands behind it." },
  { id: "skewer", name: "Skewer", about: "Attack a valuable piece. When it moves away, you take what was hiding behind it." },
  { id: "discoveredAttack", name: "Discovered attack", about: "Move one piece out of the way to open an attack from the piece behind it." },
  { id: "backRankMate", name: "Back-rank mate", about: "The king is trapped on its edge row by its own pieces. A rook or queen finishes it." },
  { id: "mateIn2", name: "Mate in two", about: "Force checkmate in two moves. Look first at checks that leave only one reply." },
  { id: "trappedPiece", name: "Trapped piece", about: "Find a piece with no safe square to go to, then attack it." },
  { id: "capturingDefender", name: "Remove the defender", about: "Take the piece that protects something else, then win what it was protecting." },
  { id: "deflection", name: "Deflection", about: "Force a piece to leave the square or job it's guarding." },
  { id: "promotion", name: "Pawn promotion", about: "Get a pawn to the last row and turn it into a queen." },
];
export const TASK_TYPES = ["lesson", "drill", "mixed", "extra"];

const byId = new Map(TACTICS.map((t) => [t.id, t]));
export const tacticOf = (task) => byId.get(task.tactic);

export const DRILL_SIZE = 6;
const FIRST_RATING = 600, RANGE = 300, LAP_STEP = 100;
const MIN_CHOICE = 60;              // a range needs at least this many puzzles to be worth using
const REVIEW_AFTER = [3, 6, 9, 11]; // a mixed review follows this many tactics in each lap
const WEAK_WINDOW = 12, WEAK_MIN = 6, WEAK_BELOW = 0.6; // weak: under 60% of the last 12 solved first time
const EXTRA_GAP = 2;                // at least this many other tasks between extra practices

/** The planned tasks of one lap. Only lap 1 has lessons. */
export function lapTasks(lap) {
  const tasks = [];
  TACTICS.forEach(({ id }, i) => {
    if (lap === 1) tasks.push({ type: "lesson", tactic: id, lap });
    tasks.push({ type: "drill", tactic: id, lap });
    const part = REVIEW_AFTER.indexOf(i + 1);
    if (part >= 0) tasks.push({ type: "mixed", part: part + 1, lap });
  });
  return tasks;
}

const key = (t) => `${t.type}:${t.tactic ?? t.part}:${t.lap}`;

/** Planned tasks not done yet, up to the end of the lap after the next one due. */
export function upcoming(completed) {
  const done = new Set(completed.map(key));
  for (let lap = 1; ; lap++) {
    const left = lapTasks(lap).filter((t) => !done.has(key(t)));
    if (left.length) return [...left, ...lapTasks(lap + 1).filter((t) => !done.has(key(t)))];
  }
}

/** The tactic he most often misses, or null. Only counts first tries at a puzzle in a drill. */
export function weakestTactic(attempts, except) {
  let worst = null, worstRate = WEAK_BELOW;
  for (const { id } of TACTICS) {
    if (id === except) continue;
    const recent = attempts.filter((a) => a.tactic === id && a.firstTime).slice(-WEAK_WINDOW);
    if (recent.length < WEAK_MIN) continue;
    const rate = recent.filter((a) => a.wrong === 0 && !a.hint && !a.shown).length / recent.length;
    if (rate < worstRate) { worst = id; worstRate = rate; }
  }
  return worst;
}

/** Decide the next task. Extra practice never comes between a lesson and its drill. */
export function pickNext(completed, attempts) {
  const [planned] = upcoming(completed);
  const last = completed.at(-1);
  const recentExtra = completed.slice(-EXTRA_GAP).some((t) => t.type === "extra");
  if (last && last.type !== "lesson" && !recentExtra) {
    const tactic = weakestTactic(attempts, last.tactic);
    if (tactic) return { type: "extra", tactic, lap: planned.lap };
  }
  return planned;
}

/** The puzzles to draw on for a tactic. Past the hardest puzzles available, the hardest range is reused. */
export function puzzlesFor(tactic, level, puzzles) {
  const all = puzzles[tactic];
  const top = all[all.length - 1][3];
  let low = Math.min(FIRST_RATING + (level - 1) * LAP_STEP, top);
  for (;;) {
    const found = all.filter((p) => p[3] >= low && p[3] < low + RANGE);
    if (found.length >= Math.min(MIN_CHOICE, all.length) || low <= all[0][3]) return found;
    low -= LAP_STEP;
  }
}

/** Choose a task's puzzles, easiest first. `lastUsed` maps a puzzle id to when it was last tried. */
export function choosePuzzles(task, { puzzles, lastUsed, learned, random = Math.random }) {
  const chosen = task.type === "mixed"
    ? chooseMixed(task, { puzzles, lastUsed, learned, random })
    // Extra practice uses the puzzles from a lap earlier, to rebuild the basics.
    : chooseSpread(puzzlesFor(task.tactic, task.type === "extra" ? Math.max(1, task.lap - 1) : task.lap, puzzles), lastUsed, random);
  return chosen.sort((a, b) => a[3] - b[3]).map((p) => p[0]);
}

const leastRecent = (pool, lastUsed) => pool.filter((p) => lastUsed.has(p[0])).sort((a, b) => lastUsed.get(a[0]) - lastUsed.get(b[0]));

function chooseSpread(pool, lastUsed, random) {
  const unused = pool.filter((p) => !lastUsed.has(p[0]));
  if (unused.length < DRILL_SIZE) return [...unused, ...leastRecent(pool, lastUsed)].slice(0, DRILL_SIZE);
  // One from each slice of the range, so the drill climbs in difficulty.
  return Array.from({ length: DRILL_SIZE }, (_, i) => {
    const from = Math.floor((i * unused.length) / DRILL_SIZE);
    const to = Math.floor(((i + 1) * unused.length) / DRILL_SIZE);
    return unused[from + Math.floor(random() * (to - from))];
  });
}

function chooseMixed(task, { puzzles, lastUsed, learned, random }) {
  const order = learned.map((id) => [random(), id]).sort((a, b) => a[0] - b[0]).map(([, id]) => id);
  const chosen = [], taken = new Set();
  for (let i = 0; chosen.length < DRILL_SIZE; i++) {
    const pool = puzzlesFor(order[i % order.length], task.lap, puzzles).filter((p) => !taken.has(p[0]));
    const unused = pool.filter((p) => !lastUsed.has(p[0]));
    const puzzle = unused.length ? unused[Math.floor(random() * unused.length)] : leastRecent(pool, lastUsed)[0];
    chosen.push(puzzle);
    taken.add(puzzle[0]);
  }
  return chosen;
}
