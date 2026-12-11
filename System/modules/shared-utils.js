export const $ = id => document.getElementById(id);

export function createId() {
  return globalThis.crypto?.randomUUID?.()
    || `note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function iso(date) {
  const value = new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

export function localDate(dateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return null;
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return iso(date) === dateKey ? date : null;
}

export function addDays(date, count) {
  const result = new Date(date);
  result.setDate(result.getDate() + count);
  return result;
}

export function addMonthsClamped(date, count) {
  const day = date.getDate();
  const result = new Date(date.getFullYear(), date.getMonth() + count, 1);
  result.setDate(Math.min(day, new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()));
  return result;
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

export function setThemeColor(theme) {
  const colors = { paper: '#fffefa', garden: '#f3f7ed', night: '#202a30' };
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = colors[theme] || colors.paper;
}
