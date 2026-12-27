// The path: an endless sequence of tasks, worked out from its position rather than stored.

export const TACTICS = [
  { id: "mateIn1", name: "Mate in one", about: "Find the single move that checkmates. Check every square the king could escape to." },
  { id: "fork", name: "Fork", about: "One piece attacks two or more targets at once. Your opponent can only save one." },
  { id: "pin", name: "Pin", about: "A piece can't move, or shouldn't, because something more valuable stands behind it." },
  { id: "skewer", name: "Skewer", about: "Attack a valuable piece. When it moves away, you take what was hiding behind it." },
  { id: "discoveredAttack", name: "Discovered attack", about: "Move one piece out of the way to open an attack from the piece behind it." },
  { id: "backRankMate", name: "Back-rank mate", about: "The king is trapped on its edge row by its own pieces. A rook or queen finishes it." },
  { id: "mateIn2", name: "Mate in two", about: "Force checkmate in two moves. Look first at checks that leave only one reply." },
];

export const DRILL_SIZE = 6;
const FIRST_RATING = 600, RANGE = 300, LAP_STEP = 100;
const MIN_CHOICE = 60; // a range needs at least this many puzzles to be worth using

const FIRST_LAP = TACTICS.length * 2; // lap 1 has a lesson before each drill

export function taskAt(index) {
  if (index < FIRST_LAP) {
    return { index, type: index % 2 ? "drill" : "lesson", lap: 1, tactic: TACTICS[Math.floor(index / 2)] };
  }
  const later = index - FIRST_LAP;
  return { index, type: "drill", lap: Math.floor(later / TACTICS.length) + 2, tactic: TACTICS[later % TACTICS.length] };
}

/** The first task after a lap. */
export const lapEnd = (lap) => FIRST_LAP + (lap - 1) * TACTICS.length;

/** The puzzles a task can draw on. Past the hardest puzzles available, the hardest range is reused. */
export function puzzlesFor(task, puzzles) {
  const all = puzzles[task.tactic.id];
  const top = all[all.length - 1][3];
  let low = Math.min(FIRST_RATING + (task.lap - 1) * LAP_STEP, top);
  for (;;) {
    const found = all.filter((p) => p[3] >= low && p[3] < low + RANGE);
    if (found.length >= Math.min(MIN_CHOICE, all.length) || low <= all[0][3]) return found;
    low -= LAP_STEP;
  }
}

/** Choose a drill's puzzles, easiest first. `lastUsed` maps a puzzle id to when it was last tried. */
export function choosePuzzles(task, puzzles, lastUsed, random = Math.random) {
  const pool = puzzlesFor(task, puzzles);
  const unused = pool.filter((p) => !lastUsed.has(p[0]));
  let chosen;
  if (unused.length >= DRILL_SIZE) {
    // One from each slice of the range, so the drill climbs in difficulty.
    chosen = Array.from({ length: DRILL_SIZE }, (_, i) => {
      const from = Math.floor((i * unused.length) / DRILL_SIZE);
      const to = Math.floor(((i + 1) * unused.length) / DRILL_SIZE);
      return unused[from + Math.floor(random() * (to - from))];
    });
  } else {
    const oldest = pool.filter((p) => lastUsed.has(p[0])).sort((a, b) => lastUsed.get(a[0]) - lastUsed.get(b[0]));
    chosen = [...unused, ...oldest].slice(0, DRILL_SIZE);
  }
  return chosen.sort((a, b) => a[3] - b[3]).map((p) => p[0]);
}
