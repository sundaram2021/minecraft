import { RECIPES } from '../crafting/Recipes.js';
import { available, requirements, needsTable, keyOf, move } from '../crafting/Inventory.js';
import { stationAction } from '../world/Stations.js';
import { objectives } from '../core/Objectives.js';

export async function registerPlayTools(context, game) {
  const register = (name, description, properties, execute, required = [], readOnlyHint = false) =>
    context.registerTool({
      name,
      description,
      inputSchema: { type: 'object', properties, required },
      annotations: { readOnlyHint },
      execute,
    });
  const choice = (...values) => ({ type: 'string', enum: values });
  const slot = { type: 'integer', minimum: 0, maximum: 35 };
  const coordinates = { x: { type: 'integer' }, y: { type: 'integer' }, z: { type: 'integer' } };
  const target = (p) =>
    p.x !== undefined
      ? p
      : game.raycaster.castRay(game.player.physics.getEyePosition(), game.cameraController.getForwardVector())
          .blockPos;
  await register(
    'session_control',
    'Start or resume a game without pointer lock, pause, save, respawn after death or close a menu.',
    {
      action: choice('start', 'pause', 'resume', 'save', 'respawn', 'close'),
      mode: choice('creative', 'survival'),
    },
    async ({ action, mode }) => {
      if (action === 'save') return { success: await game.autoSave() };
      if (action === 'respawn') {
        if (game.player.health > 0) return { success: false, message: 'Player is alive.' };
        game.spawn();
      }
      if (action === 'start') game.start(mode, false);
      if (action === 'pause') {
        game.isPaused = true;
        game.inputManager.exitPointerLock();
      } else game.closeModals(false);
      game.broadcastUI();
      return { success: true, started: game.started, paused: game.isPaused, mode: game.player.gameMode };
    },
    ['action'],
  );
  await register(
    'get_journey',
    'Read the objective, weather, day, nearby creatures and ground items.',
    {},
    () => ({
      success: true,
      started: game.started,
      paused: game.isPaused,
      day: game.day,
      objective: objectives[game.progress],
      weather: game.weather.isRaining ? 'rain' : game.weather.isSnowing ? 'snow' : 'clear',
      creatures: game.mobManager.mobs.map((m) => ({ type: m.type, health: m.health, ...m.position })),
      drops: game.itemDrops
        .slice(0, 64)
        .map((d) => ({ item: keyOf(d.itemId), count: d.count, ...d.position })),
    }),
    [],
    true,
  );
  await register(
    'move_inventory_item',
    'Move or swap a stack. Slots 0–8 are the hotbar.',
    { from: slot, to: slot, single: { type: 'boolean' } },
    ({ from, to, single }) => {
      const success = move(game.player.inventory, from, to, single);
      game.broadcastUI();
      return { success };
    },
    ['from', 'to'],
  );
  await register(
    'list_recipes',
    'Read recipe indices, costs, available counts and table requirements. Any planks can replace oak planks.',
    { filter: { type: 'string' } },
    ({ filter = '' }) => ({
      success: true,
      recipes: RECIPES.map((r, index) => ({
        index,
        item: keyOf(r.result.id),
        count: r.result.count,
        table: needsTable(r),
        costs: requirements(r).map((c) => ({
          item: keyOf(c.id),
          count: c.count,
          available: available(game.player.inventory, c),
        })),
      })).filter((r) => r.item.includes(filter.toLowerCase().replaceAll(' ', '_'))),
    }),
    [],
    true,
  );
  await register(
    'craft_item',
    'Craft by recipe index. For a table recipe aim at it or provide nearby table coordinates.',
    {
      index: { type: 'integer', minimum: 0, maximum: RECIPES.length - 1 },
      times: { type: 'integer', minimum: 1, maximum: 64 },
      ...coordinates,
    },
    (p) => game.craft(p.index, p.times, target(p)),
    ['index'],
  );
  await register(
    'use_held_item',
    'Use the same right-click action as the player, or drop a single item.',
    { action: choice('use', 'drop') },
    ({ action }) => {
      if (game.busy) return { success: false, message: 'Start or resume the game and close menus first.' };
      if (action === 'drop') return { success: game.drop() };
      const success = game.handleRightClick();
      return {
        success: !!success,
        message: success ? undefined : 'No usable item or target within reach.',
        held: game.player.getSelectedSlot(),
        menu: game.isFurnaceOpen
          ? 'furnace'
          : game.isChestOpen
            ? 'chest'
            : game.isCraftingTableOpen
              ? 'table'
              : null,
      };
    },
    ['action'],
  );
  await register(
    'station_action',
    'Inspect or transfer items at a nearby chest or furnace. Deposit by pack index. Withdraw by chest index or furnace index 0 input, 1 fuel, 2 output.',
    {
      action: choice('inspect', 'deposit', 'withdraw'),
      index: slot,
      single: { type: 'boolean' },
      ...coordinates,
    },
    (p) => stationAction(game, target(p) || {}, p.action, p.index, p.single),
    ['action'],
  );
}
