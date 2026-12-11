export function hasDiaryEntry(entry) {
  return Boolean(entry?.feeling || entry?.entry);
}
