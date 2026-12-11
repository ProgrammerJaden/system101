import { createId } from './shared-utils.js';

export function normalizeInventory(value) {
  const entries = Array.isArray(value) ? value : String(value || '').split(/[\n,]+/);
  return entries.map(entry => typeof entry === 'string'
    ? { name: entry.trim(), category: 'Other' }
    : { name: String(entry?.name || '').trim(), category: String(entry?.category || 'Other') })
    .filter(entry => entry.name);
}

export function normalizeSkills(value) {
  const entries = Array.isArray(value) ? value : String(value || '').split(/[\n,]+/);
  return entries.map(skill => String(skill).trim()).filter(Boolean);
}

export function normalizeShoppingList(value) {
  if (!Array.isArray(value)) return [];
  return value.map(item => ({
    id: String(item?.id || createId()),
    name: String(item?.name || '').trim(),
    done: Boolean(item?.done)
  })).filter(item => item.name);
}

export function inventoryCategoryClass(category) {
  return `category-${String(category || 'Other').toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`;
}
