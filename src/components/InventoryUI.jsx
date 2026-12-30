import { useState } from 'react';
import {
  Backpack,
  Hammer,
  Box,
  Flame,
  Search,
  Castle,
  House,
  Landmark,
  Droplets,
  DoorOpen,
  TowerControl,
} from 'lucide-react';
import { Panel } from './Title.jsx';
import { ItemSlot } from './ItemSlot.jsx';
import { BLOCKS as B, BLOCK_DEFS } from '../game/world/Blocks.js';
import { RECIPES } from '../game/crafting/Recipes.js';
import { available, label, needsTable, requirements, stack, move } from '../game/crafting/Inventory.js';
import { itemAtlas } from '../game/crafting/ItemAtlas.js';
import { stationAction } from '../game/world/Stations.js';
import { furnaceManager } from '../game/world/FurnaceManager.js';
import { sound } from '../game/audio/SoundSynthesizer.js';

const catalog = [
  ...Object.values(B).filter((id) => id && BLOCK_DEFS[id] && ![B.SPROUT, B.YOUNG_WHEAT].includes(id)),
  ...Object.keys(itemAtlas.cache).filter((id) => id !== 'torch'),
];
const recipes = RECIPES.map((r, index) => ({ index, ...r, costs: requirements(r) }));
const plans = [
  ['cottage', House],
  ['castle', Castle],
  ['watchtower', TowerControl],
  ['fountain', Droplets],
  ['pyramid', Landmark],
  ['portal', DoorOpen],
];

export function BuildMenuUI({ game }) {
  return (
    <Panel title="Quick build" icon={<Hammer />} close={() => game.closeModals()}>
      <p>
        Choose a blueprint to build ahead of you. This uses free blocks in either mode and replaces terrain.
        Press R to undo.
      </p>
      <div className="plans">
        {plans.map(([type, Icon]) => (
          <button
            key={type}
            onClick={() => {
              game.buildStructure(type);
              game.closeModals();
            }}
          >
            <Icon />
            {type}
          </button>
        ))}
      </div>
    </Panel>
  );
}

export function InventoryUI({ game, state }) {
  const [from, select] = useState(null);
  const [filter, search] = useState('');
  const [msg, report] = useState('');
  const [tab, switchTab] = useState(
    state.gameMode === 'creative' && !state.isCraftingTableOpen ? 'Blocks' : 'Recipes',
  );
  const { player } = game;
  const slots = player.inventory;
  const table = state.isCraftingTableOpen;
  const pos = state.chestPos || state.furnacePos;
  const { furnace, chest } = pos ? stationAction(game, pos) : {};
  const Icon = table ? Hammer : furnace ? Flame : chest ? Box : Backpack;
  const title = table ? 'Crafting table' : furnace ? 'Furnace' : chest ? 'Chest' : 'Field pack';
  const transfer = (action, i, one = false) => {
    const result = stationAction(game, pos, action, i, one);
    report(result.message || '');
    if (result.success) sound.playClick();
  };
  const click = (i, one = false) => {
    if (pos) return transfer('deposit', i, one);
    if (from === null) {
      if (slots[i]) select(i);
      else if (i < 9) game.inputManager.onHotbarSelect(i);
    } else {
      if (from !== i) move(slots, from, i, one);
      if (!one || !slots[from] || i === from) select(null);
      game.broadcastUI();
    }
    sound.playClick();
    report('');
  };
  const matches = (id) => label(id).toLowerCase().includes(filter.toLowerCase().trim());
  const list = recipes
    .filter((r) => matches(r.result.id))
    .map((r) => ({
      ...r,
      locked: needsTable(r) && !table,
      can: r.costs.every((c) => available(slots, c) >= c.count),
    }))
    .sort((a, b) => Number(a.locked) - Number(b.locked) || Number(b.can) - Number(a.can));
  const section = (start, end) => (
    <div className="grid">
      {slots.slice(start, end).map((item, j) => {
        const i = start + j;
        return (
          <ItemSlot
            key={i}
            item={item}
            selected={i === from || (from === null && i === player.selectedHotbarIndex)}
            number={i < 9 ? i + 1 : null}
            onClick={() => click(i)}
            onRight={() => click(i, true)}
          />
        );
      })}
    </div>
  );
  return (
    <Panel title={title} icon={<Icon />} close={() => game.closeModals()} wide={!pos}>
      <div className="workspace">
        <div>
          {chest && (
            <>
              <h3>In storage</h3>
              <div className="grid">
                {chest.map((item, i) => (
                  <ItemSlot
                    key={i}
                    item={item}
                    onClick={() => transfer('withdraw', i)}
                    onRight={() => transfer('withdraw', i, true)}
                  />
                ))}
              </div>
            </>
          )}
          {furnace && (
            <div className="smelt">
              {['input', 'fuel', 'output'].map((key, i) => (
                <div key={key}>
                  <h3>{key}</h3>
                  <ItemSlot
                    item={furnace[key]}
                    onClick={() => transfer('withdraw', i)}
                    onRight={() => transfer('withdraw', i, true)}
                  />
                </div>
              ))}
              <progress max={furnaceManager.smeltTime} value={furnace.cookTime} />
              <p>
                {furnace.burnTime > 0 ? Math.ceil(furnace.burnTime) + 's fuel left' : 'Add fuel'} ·{' '}
                {furnace.input ? 'Smelt ' + label(furnace.input.id) : 'Add input'}
              </p>
            </div>
          )}
          <h3>Inventory</h3>
          {section(9, 36)}
          <h3>Hotbar</h3>
          {section(0, 9)}
          <p role="status">
            {msg ||
              (pos
                ? 'Click to transfer a stack. Right-click for one item.'
                : from !== null
                  ? label(slots[from]?.id) + ' · Click to move or swap. Right-click to place one.'
                  : 'Click an item, then choose a slot. Right-click to move one.')}
          </p>
        </div>
        {!pos && (
          <aside>
            <div className="tabs">
              {(player.gameMode === 'creative' ? ['Blocks', 'Recipes'] : ['Recipes']).map((t) => (
                <button
                  key={t}
                  className={t === tab ? 'active' : ''}
                  onClick={() => {
                    search('');
                    switchTab(t);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="filter">
              <Search size={16} />
              <input
                type="search"
                aria-label="Filter items"
                placeholder={tab === 'Blocks' ? 'Find a block or tool' : 'Find a recipe'}
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
            </div>
            <div className={tab === 'Blocks' ? 'catalog scroll' : 'scroll'}>
              {tab === 'Blocks'
                ? catalog.filter(matches).map((id) => (
                    <ItemSlot
                      key={id}
                      item={stack(id)}
                      onClick={() => {
                        const index = from ?? player.selectedHotbarIndex;
                        slots[index] = stack(id, 64);
                        select(null);
                        report(label(id) + ' equipped in slot ' + (index + 1));
                        sound.playClick();
                        game.broadcastUI();
                      }}
                    />
                  ))
                : list.map((r) => (
                    <div key={r.index} className="recipe">
                      <ItemSlot
                        item={r.result}
                        disabled={r.locked || !r.can}
                        onClick={() =>
                          report(
                            game.craft(r.index, 1, game.tablePos).message || 'Crafted ' + label(r.result.id),
                          )
                        }
                      />
                      <div>
                        <strong>{label(r.result.id)}</strong>
                        <div>
                          {r.costs.map((c) => (
                            <span key={c.id} className={available(slots, c) >= c.count ? 'enough' : ''}>
                              {c.count} {c.id === B.OAK_PLANKS ? 'Planks' : label(c.id)}
                            </span>
                          ))}
                        </div>
                      </div>
                      <button
                        disabled={r.locked || !r.can}
                        onClick={() => {
                          select(null);
                          report(
                            game.craft(r.index, 1, game.tablePos).message || 'Crafted ' + label(r.result.id),
                          );
                        }}
                      >
                        {r.locked ? 'Table' : 'Craft'}
                      </button>
                    </div>
                  ))}
              {tab === 'Recipes' && !list.length && <p>No matching recipes.</p>}
            </div>
            <p>
              {tab === 'Blocks'
                ? 'Click to equip in the selected slot.'
                : table
                  ? 'All recipes unlocked.'
                  : 'Place and use a crafting table for larger recipes.'}
            </p>
          </aside>
        )}
      </div>
    </Panel>
  );
}
