import { Sun, Moon, CloudRain, Snowflake, Feather, Diamond, Apple, Heart, Wind } from 'lucide-react';
import { ItemSlot } from './ItemSlot.jsx';
import { label } from '../game/crafting/Inventory.js';
import { objectives } from '../game/core/Objectives.js';

export function HUD({ game, state: s }) {
  const Weather =
    s.weather === 'Rain'
      ? CloudRain
      : s.weather === 'Snow'
        ? Snowflake
        : s.timeOfDay > 0.52 || s.timeOfDay < 0.01
          ? Moon
          : Sun;
  const item = s.inventory[s.selectedSlotIndex];
  const survival = s.gameMode === 'survival';
  const gauge = (Icon, value, style) => (
    <div className={'gauge ' + style}>
      <Icon size={18} fill="currentColor" />
      <span>
        <i style={{ width: 5 * value + '%' }} />
      </span>
    </div>
  );
  return (
    <div className={'hud' + (s.hurt ? ' hit' : '') + (s.underwater ? ' submerged' : '')}>
      <div className="place">
        <Weather size={19} /> Day {s.day} <em /> {s.biome}
      </div>
      <div className="task">
        {survival ? (
          <>
            <Diamond size={15} fill="currentColor" />
            {objectives[s.progress]}
          </>
        ) : (
          <>
            <Feather size={17} />
            Creative · {s.flying ? 'Flying' : 'F to fly'}
          </>
        )}
      </div>
      <div className="reticle">{s.mining > 0 && <progress value={s.mining} max="1" />}</div>
      <div className="belt">
        <div className="itemName" key={s.selectedSlotIndex + ':' + item?.id}>
          {item ? label(item.id) : 'Empty hand'}
        </div>
        {survival && (
          <div className="gauges">
            {gauge(Heart, s.health, 'hp')}
            {s.oxygen < 20 && gauge(Wind, s.oxygen, 'air')}
            {gauge(Apple, s.hunger, 'food')}
          </div>
        )}
        <div className="hotbar">
          {s.inventory.slice(0, 9).map((slot, i) => (
            <ItemSlot
              key={i}
              item={slot}
              number={i + 1}
              selected={s.selectedSlotIndex === i}
              onClick={() => game.inputManager.onHotbarSelect(i)}
            />
          ))}
        </div>
      </div>
      <div className="shortcuts">
        <kbd>E</kbd> Pack <kbd>B</kbd> Build <kbd>Esc</kbd> Pause
      </div>
      {s.showDebug && (
        <pre>
          {s.fps} FPS · {game.renderer.info.render.calls} calls · {game.chunkManager.chunks.size} chunks{'\n'}
          XYZ {s.posX} {s.posY} {s.posZ} · {s.weather} · {Math.round(game.scale * 100)}%{'\n'}
          {game.mobManager.mobs.length} creatures · {game.chunkManager.worker ? 'Worker' : 'Main thread'}
        </pre>
      )}
    </div>
  );
}
