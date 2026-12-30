import { chestManager } from './ChestManager.js';
import { furnaceManager } from './FurnaceManager.js';
import { BLOCKS } from './Blocks.js';
import { insert } from '../crafting/Inventory.js';

// Inspection, player clicks and agent commands all use the same live slots.
export function stationAction(game, pos, action = 'inspect', index = 0, single = false) {
  const { x, y, z } = pos;
  const slots = game.player.inventory;
  const fail = (message) => ({ success: false, message });
  if (
    ![x, y, z].every(Number.isInteger) ||
    game.player.physics.getEyePosition().distanceTo({ x: x + 0.5, y: y + 0.5, z: z + 0.5 }) > 6
  )
    return fail('Move closer to the station.');
  const id = game.chunkManager.getBlock(x, y, z);
  const chest = id === BLOCKS.CHEST ? chestManager.getOrCreate(x, y, z) : null;
  const furnace = id === BLOCKS.FURNACE ? furnaceManager.getOrCreate(x, y, z) : null;
  if (!chest && !furnace) return fail('Aim at a chest or furnace.');
  if (action === 'inspect') return { success: true, chest, furnace };
  if (!Number.isInteger(index) || index < 0 || index >= slots.length) return fail('Invalid slot.');
  if (action === 'deposit') {
    const item = slots[index];
    if (!item) return fail('Empty slot.');
    const count = single ? 1 : item.count;
    if (chest) {
      if (!insert(chest, { ...item, count })) return fail('Chest full.');
    } else {
      const field = furnaceManager.getSmeltResult(item.id)
        ? 'input'
        : furnaceManager.getFuelValue(item.id) > 0
          ? 'fuel'
          : null;
      if (!field) return fail('Choose ore, sand, raw meat, wood or fuel.');
      const prev = furnace[field];
      if (prev && (prev.id !== item.id || prev.count + count > 64))
        return fail('Empty the ' + field + ' slot first.');
      furnace[field] = { id: item.id, count: (prev?.count || 0) + count };
    }
    item.count -= count;
    if (!item.count) slots[index] = null;
  } else if (action === 'withdraw') {
    const key = chest ? index : ['input', 'fuel', 'output'][index];
    const source = chest || furnace;
    const item = source[key];
    if (!item) return fail('Empty slot.');
    const count = single ? 1 : item.count;
    if (!insert(slots, { ...item, count })) return fail('Pack full.');
    item.count -= count;
    if (!item.count) source[key] = null;
    if (key === 'input' && !source[key]) source.cookTime = 0;
  } else return fail('Unknown action.');
  game.broadcastUI();
  return { success: true, chest, furnace };
}
