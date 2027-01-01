// Saved progress: one plain object, kept in the phone's storage and used as the backup file.
//   completed: finished tasks in order, each with its result
//   current:   the task he's on (null only before the tutor first picks one)
//   attempts:  every puzzle attempt
//   drills:    unfinished drills, by their place on the path
//   log:       every finished activity, including games and replays (see activity.js)
import { ACTIVITY_TYPES, record } from "./activity.js";
import { TACTICS, TASK_TYPES } from "./path.js";

export const KEY = "chess-tutor-progress";
const FORMAT = 4;

export const emptyProgress = () => ({ format: FORMAT, completed: [], current: null, attempts: [], drills: {}, log: [] });

const isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const count = (n) => Number.isInteger(n) && n >= 0;
const isTask = (t) => isObject(t) && TASK_TYPES.includes(t.type) && count(t.lap) && t.lap >= 1
  && (t.type === "mixed" ? count(t.part) : TACTICS.some((x) => x.id === t.tactic));

// --- Older formats ---

/** Format 1 had no lessons, so its tasks move along to make room. Lessons he went past are marked as missed. */
function from1(p) {
  const place = (i) => (i < 7 ? i * 2 + 1 : i + 7);
  const completed = [];
  const missed = () => ({ lesson: true, missed: true });
  p.completed.forEach((c, i) => { if (i < 7) completed.push(missed()); completed.push(c); });
  // Part-way through a drill: let him finish it before the lessons start.
  const drills = Object.fromEntries(Object.entries(p.drills).map(([i, d]) => [place(Number(i)), d]));
  if (p.completed.length < 7 && p.drills[p.completed.length]) completed.push(missed());
  return { ...p, format: 2, completed, drills };
}

/** Format 2 worked a task out from its place: 7 lesson and drill pairs, then laps of 7 drills. */
function from2(p) {
  const taskAt = (i) => (i < 14
    ? { type: i % 2 ? "drill" : "lesson", tactic: TACTICS[Math.floor(i / 2)].id, lap: 1 }
    : { type: "drill", tactic: TACTICS[i % 7].id, lap: Math.floor(i / 7) });
  const completed = p.completed.map(({ lesson, ...result }, i) => ({ ...taskAt(i), ...result }));
  // Stay on a drill he has started, or whose lesson he has just read. Otherwise the path picks.
  const here = completed.length, last = p.completed.at(-1);
  const stay = p.drills[here] || (last?.lesson && !last.missed);
  return { ...p, format: 3, completed, current: stay ? taskAt(here) : null };
}

/** Format 3 had no log, so estimate one from the finished tasks. Replays and games weren't dated, so they're lost. */
function from3(p) {
  const log = [];
  const dated = p.completed.filter((c) => Number.isFinite(c.at)).sort((a, b) => a.at - b.at);
  for (const { at, ...task } of dated) record(log, task, at);
  return { ...p, format: 4, log };
}

function validOld(p) {
  return p.completed.every((c) => isObject(c) && (c.lesson === true || (count(c.clean) && count(c.total))));
}
const validNow = (p) => p.completed.every((c) => isTask(c) && (c.type === "lesson" || (count(c.clean) && count(c.total))))
  && (p.current === null || isTask(p.current));
const validLog = (log) => Array.isArray(log) && log.every((a) => isObject(a) && ACTIVITY_TYPES.includes(a.type)
  && Number.isFinite(a.at) && /^\d{4}-\d{2}-\d{2}$/.test(a.day) && count(a.points));

/** Read progress from text. Throws if it isn't valid chess-tutor progress. */
export function parseProgress(text) {
  let p;
  try { p = JSON.parse(text); } catch { throw new Error("That file isn't a chess tutor backup."); }
  if (isObject(p) && p.format > FORMAT) throw new Error("That backup is from a newer version of the app.");
  const ok = isObject(p) && [1, 2, 3, 4].includes(p.format) && Array.isArray(p.completed) && Array.isArray(p.attempts) && isObject(p.drills)
    && (p.format >= 3 ? validNow(p) : validOld(p))
    && (p.format < 4 || validLog(p.log))
    && p.attempts.every((a) => isObject(a) && typeof a.puzzle === "string" && Number.isFinite(a.at))
    && Object.entries(p.drills).every(([k, d]) => /^\d+$/.test(k) && Number(k) <= p.completed.length && isObject(d)
      && Array.isArray(d.queue) && d.queue.length > 0 && d.queue.every((id) => typeof id === "string")
      && count(d.total) && count(d.clean) && count(d.wrong) && Array.isArray(d.seen) && typeof d.hint === "boolean");
  if (!ok) throw new Error("That file isn't a chess tutor backup.");
  if (p.format === 1) p = from1(p);
  if (p.format === 2) p = from2(p);
  if (p.format === 3) p = from3(p);
  return p;
}

export function loadProgress(storage) {
  const text = storage.getItem(KEY);
  if (text === null) return emptyProgress();
  try {
    return parseProgress(text);
  } catch {
    storage.setItem(`${KEY}-unreadable`, text); // keep it rather than overwrite it
    return emptyProgress();
  }
}

export const saveProgress = (storage, progress) => storage.setItem(KEY, JSON.stringify(progress));
