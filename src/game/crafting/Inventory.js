import { BLOCKS as B, getBlockDef } from '../world/Blocks.js';
import { RECIPES } from './Recipes.js';

export const planks = Object.entries(B)
  .filter(([key]) => key.endsWith('_PLANKS'))
  .map(([, id]) => id);
const tools = new Map(RECIPES.filter((r) => r.result.durability).map((r) => [r.result.id, r.result]));
export const stack = (id, count = 1) => (tools.has(id) ? { ...tools.get(id) } : { id, count });
export const label = (id) =>
  typeof id === 'number'
    ? getBlockDef(id).name
    : String(id)
        .replaceAll('_', ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
export const keyOf = (id) =>
  typeof id === 'string'
    ? id
    : Object.keys(B)
        .find((key) => B[key] === id)
        ?.toLowerCase();
export const countOf = (slots, id) => slots.reduce((sum, s) => sum + (s?.id === id ? s.count : 0), 0);
const copy = (slots) => slots.map((s) => (s ? { ...s } : null));

// Stage the whole transfer before mutating either side. A full pack must never
// partly collect a drop and leave the original stack on the ground.
export function insert(slots, item) {
  if (!item || !Number.isInteger(item.count) || item.count < 1) return false;
  const limit = item.durability ? 1 : 64;
  let room = 0;
  for (const slot of slots) {
    if (!slot) room += limit;
    else if (slot.id === item.id && limit > 1) room += limit - slot.count;
  }
  if (room < item.count) return false;
  let left = item.count;
  if (limit > 1)
    for (const slot of slots) {
      if (slot?.id !== item.id) continue;
      const n = Math.min(left, 64 - slot.count);
      slot.count += n;
      left -= n;
      if (!left) return true;
    }
  while (left) {
    const n = Math.min(left, limit);
    slots[slots.indexOf(null)] = { ...item, count: n };
    left -= n;
  }
  return true;
}

export function move(slots, from, to, single = false) {
  const a = slots[from],
    b = slots[to];
  if (!a || from === to || ![from, to].every((i) => Number.isInteger(i) && i >= 0 && i < slots.length))
    return false;
  if (b && (b.id !== a.id || a.durability)) {
    if (single) return false;
    slots[from] = b;
    slots[to] = a;
    return true;
  }
  const n = Math.min(single ? 1 : a.count, 64 - (b?.count || 0));
  if (!n) return false;
  slots[to] = { ...a, count: (b?.count || 0) + n };
  a.count -= n;
  if (!a.count) slots[from] = null;
  return true;
}

export function requirements(recipe) {
  const costs = new Map();
  if (recipe.pattern) {
    for (const id of recipe.pattern.flat()) if (id != null) costs.set(id, (costs.get(id) || 0) + 1);
  } else for (const { id, count } of recipe.ingredients) costs.set(id, count);
  return [...costs].map(([id, count]) => ({ id, count }));
}
export const needsTable = (r) => !!r.pattern && (r.pattern.length > 2 || r.pattern[0].length > 2);
export const available = (slots, cost) =>
  cost.id === B.OAK_PLANKS
    ? planks.reduce((sum, id) => sum + countOf(slots, id), 0)
    : countOf(slots, cost.id);
export function craft(slots, recipe, table = false, times = 1) {
  if (!recipe || !Number.isInteger(times) || times < 1 || times > 64) return false;
  if (needsTable(recipe) && !table) return false;
  const draft = copy(slots);
  for (const cost of requirements(recipe)) {
    let left = cost.count * times;
    for (let i = 0; i < draft.length && left; i++) {
      const s = draft[i];
      if (!s || !(s.id === cost.id || (cost.id === B.OAK_PLANKS && planks.includes(s.id)))) continue;
      const n = Math.min(s.count, left);
      s.count -= n;
      left -= n;
      if (!s.count) draft[i] = null;
    }
    if (left) return false;
  }
  if (!insert(draft, { ...recipe.result, count: recipe.result.count * times })) return false;
  slots.splice(0, slots.length, ...draft);
  return true;
}
