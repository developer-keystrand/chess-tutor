// Saved progress: one plain object, kept in the phone's storage and used as the backup file.

export const KEY = "chess-tutor-progress";
const FORMAT = 1;

export const emptyProgress = () => ({ format: FORMAT, completed: [], attempts: [], drills: {} });

const isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const count = (n) => Number.isInteger(n) && n >= 0;

/** Read progress from text. Throws if it isn't valid chess-tutor progress. */
export function parseProgress(text) {
  let p;
  try { p = JSON.parse(text); } catch { throw new Error("That file isn't a chess tutor backup."); }
  if (isObject(p) && p.format > FORMAT) throw new Error("That backup is from a newer version of the app.");
  const ok = isObject(p) && p.format === FORMAT && Array.isArray(p.completed) && Array.isArray(p.attempts) && isObject(p.drills)
    && p.completed.every((c) => isObject(c) && count(c.clean) && count(c.total))
    && p.attempts.every((a) => isObject(a) && typeof a.puzzle === "string" && Number.isFinite(a.at))
    && Object.entries(p.drills).every(([k, d]) => /^\d+$/.test(k) && Number(k) <= p.completed.length && isObject(d)
      && Array.isArray(d.queue) && d.queue.length > 0 && d.queue.every((id) => typeof id === "string")
      && count(d.total) && count(d.clean) && count(d.wrong) && Array.isArray(d.seen) && typeof d.hint === "boolean");
  if (!ok) throw new Error("That file isn't a chess tutor backup.");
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
