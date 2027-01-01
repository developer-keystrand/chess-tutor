// Activities: the log of everything finished, the points each earns, and the streak and weekly stats worked out from it.
// No screen code. Each log entry keeps its own day, so travelling to another time zone can't move it.
//   { type, at, day, points } plus what was done: tactic or part, lap and clean solves for a task; level and outcome for a game.

export const ACTIVITY_TYPES = ["lesson", "drill", "mixed", "extra", "game"];

const DAY = 86_400_000;

/** The calendar day on this phone, such as "2027-01-04". */
export function dayOf(at) {
  const d = new Date(at), two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

// Days as whole numbers, so that adding and comparing them isn't affected by clock changes.
const toNumber = (day) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d) / DAY; };
const toDay = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const weekOf = (n) => Math.floor((n + 3) / 7); // weeks start on Monday; day 0 was a Thursday
const mondayOf = (week) => week * 7 - 3;

/** level is a place in LEVELS, so level 1 is 0. */
export function pointsFor({ type, clean = 0, level, outcome, replay = false }) {
  const full = 10 + {
    lesson: 0,
    drill: 2 * clean,
    extra: 2 * clean,
    mixed: 3 * clean,
    game: { won: 10, drawn: 5, lost: 0 }[outcome] * (level + 1),
  }[type];
  return replay ? Math.ceil(full / 2) : full;
}

/** Add a finished activity to the log. */
export function record(log, activity, at) {
  const entry = { ...activity, at, day: dayOf(at), points: pointsFor(activity) };
  log.push(entry);
  return entry;
}

/**
 * The streak counts days with an activity. One missed day in each week is forgiven; a second ends it.
 * Today only counts as missed once it's over.
 */
function streaks(days, today) {
  let length = 0, longest = 0, last = null, forgiven = new Set();
  /** Count the days missed before `day`, ending the streak if there are too many. */
  const reach = (day) => {
    for (let n = last + 1; length && n < day; n++) {
      if (forgiven.has(weekOf(n))) { length = 0; forgiven = new Set(); } else forgiven.add(weekOf(n));
    }
  };
  for (const day of days) {
    reach(day);
    length++;
    longest = Math.max(longest, length);
    last = day;
  }
  reach(today);
  return { streak: length, longest, canMissToday: !forgiven.has(weekOf(today)) };
}

export function statsOf(log, today) {
  const now = toNumber(today), thisWeek = weekOf(now);
  const weeks = new Map(); // week: { activities, points }
  const played = new Set();
  let points = 0;
  for (const a of log) {
    const n = toNumber(a.day), week = weeks.get(weekOf(n)) ?? { activities: 0, points: 0 };
    week.activities++;
    week.points += a.points;
    weeks.set(weekOf(n), week);
    played.add(n);
    points += a.points;
  }
  const days = [...played].sort((a, b) => a - b);
  const [best = null] = [...weeks].filter(([week]) => week < thisWeek).map(([, totals]) => totals)
    .sort((a, b) => b.activities - a.activities || b.points - a.points);
  return {
    points,
    ...streaks(days, now),
    playedToday: played.has(now),
    week: {
      ...(weeks.get(thisWeek) ?? { activities: 0, points: 0 }),
      days: Array.from({ length: 7 }, (_, i) => {
        const n = mondayOf(thisWeek) + i;
        return { day: toDay(n), played: played.has(n), missed: !played.has(n) && n < now && n > days[0], today: n === now };
      }),
    },
    best, // the best earlier week, by activities; null if there isn't one
  };
}
