// The computer opponent: picks a move from the engine's scores, with slips that suit the level.
// No engine or screen code here.

// depth:  how far ahead the engine looks. A shallow search misses what a weaker player misses.
// spread: how loosely it picks among good moves, in hundredths of a pawn.
// slip:   how often it makes a mistake.
// worst:  the most a mistake can cost, so that it never throws a game away in one absurd move.
export const LEVELS = [
  { name: "Level 1", about: "Makes mistakes often", depth: 1, spread: 110, slip: 0.5, worst: 450 },
  { name: "Level 2", about: "Leaves you plenty of chances", depth: 2, spread: 85, slip: 0.38, worst: 400 },
  { name: "Level 3", about: "Leaves you some chances", depth: 3, spread: 60, slip: 0.25, worst: 350 },
  { name: "Level 4", about: "Makes a mistake now and then", depth: 4, spread: 45, slip: 0.16, worst: 300 },
  { name: "Level 5", about: "Makes few mistakes", depth: 5, spread: 30, slip: 0.08, worst: 250 },
];

/** Pick a move. scored: every legal move as { move, score }, score in hundredths of a pawn, higher is better. */
export function chooseMove(scored, level, random = Math.random) {
  const best = Math.max(...scored.map((s) => s.score));
  const near = scored.filter((s) => best - s.score <= level.worst);
  // A mistake is drawn evenly from the moves within reach; otherwise better moves are likelier.
  const slipping = random() < level.slip;
  const weights = near.map((s) => (slipping ? 1 : Math.exp((s.score - best) / level.spread)));
  let left = random() * weights.reduce((a, b) => a + b, 0);
  for (const [i, w] of weights.entries()) {
    left -= w;
    if (left < 0) return near[i].move;
  }
  return near.find((s) => s.score === best).move;
}
