// Saved progress: one plain object, kept in the phone's storage and used as the backup file.

export const KEY = "chess-tutor-progress";
const FORMAT = 2;

export const emptyProgress = () => ({ format: FORMAT, completed: [], attempts: [], drills: {} });

const isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const count = (n) => Number.isInteger(n) && n >= 0;

/** Format 1 had no lessons, so its tasks move along to make room. Lessons he went past are marked as missed. */
function addLessons(p) {
  const place = (i) => (i < 7 ? i * 2 + 1 : i + 7);
  const completed = [];
  const missed = () => ({ lesson: true, missed: true });
  p.completed.forEach((c, i) => { if (i < 7) completed.push(missed()); completed.push(c); });
  // Part-way through a drill: let him finish it before the lessons start.
  const drills = Object.fromEntries(Object.entries(p.drills).map(([i, d]) => [place(Number(i)), d]));
  if (p.completed.length < 7 && p.drills[p.completed.length]) completed.push(missed());
  return { ...p, format: 2, completed, drills };
}

/** Read progress from text. Throws if it isn't valid chess-tutor progress. */
export function parseProgress(text) {
  let p;
  try { p = JSON.parse(text); } catch { throw new Error("That file isn't a chess tutor backup."); }
  if (isObject(p) && p.format > FORMAT) throw new Error("That backup is from a newer version of the app.");
  const ok = isObject(p) && (p.format === 1 || p.format === FORMAT) && Array.isArray(p.completed) && Array.isArray(p.attempts) && isObject(p.drills)
    && p.completed.every((c) => isObject(c) && (c.lesson === true || (count(c.clean) && count(c.total))))
    && p.attempts.every((a) => isObject(a) && typeof a.puzzle === "string" && Number.isFinite(a.at))
    && Object.entries(p.drills).every(([k, d]) => /^\d+$/.test(k) && Number(k) <= p.completed.length && isObject(d)
      && Array.isArray(d.queue) && d.queue.length > 0 && d.queue.every((id) => typeof id === "string")
      && count(d.total) && count(d.clean) && count(d.wrong) && Array.isArray(d.seen) && typeof d.hint === "boolean");
  if (!ok) throw new Error("That file isn't a chess tutor backup.");
  return p.format === 1 ? addLessons(p) : p;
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
