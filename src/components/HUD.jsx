import { memo } from 'react';
import { ItemSlot } from './ItemSlot.jsx';
import { Rune } from './Rune.jsx';
import { label, countOf } from '../game/crafting/Inventory.js';
import { objectives } from '../game/core/Objectives.js';

const Gauge = memo(function Gauge({ value, name }) {
  return (
    <div className={'gauge ' + name} aria-label={name + ' ' + Math.ceil(value) + ' / 20'}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={value <= i * 2 ? 'spent' : value <= i * 2 + 1 ? 'half' : ''}>
          <Rune name={name} />
        </span>
      ))}
    </div>
  );
});

function Compass({ s }) {
  const bearing = Math.atan2(s.posX - 20, Number(s.posZ) + 38);
  const offset = (angle) => Math.atan2(Math.sin(angle - s.heading), Math.cos(angle - s.heading)) * 95;
  const marker = offset(bearing);
  return (
    <div className="compass">
      {['N', 'W', 'S', 'E'].map((letter, i) => {
        const left = offset((i * Math.PI) / 2);
        return Math.abs(left) < 98 ? (
          <b key={letter} style={{ left: 100 - left }}>
            {letter}
          </b>
        ) : null;
      })}
      <span className="needle" />
      {s.progress < 7 && (
        <i style={{ left: 100 - Math.max(-93, Math.min(93, marker)) }}>
          <Rune name="beacon" size={17} />
        </i>
      )}
    </div>
  );
}

export function HUD({ game, state: s }) {
  const item = s.inventory[s.selectedSlotIndex];
  const survival = s.gameMode === 'survival';
  const night = s.timeOfDay > 0.52 || s.timeOfDay < 0.01;
  const ammo = item?.id === 'bow' && survival ? ' · ' + countOf(s.inventory, 'arrow') + ' arrows' : '';
  return (
    <div className={'hud' + (s.hurt ? ' hit' : '') + (s.underwater ? ' submerged' : '')}>
      <div className="place">
        <Rune name={night ? 'moon' : 'sun'} size={26} />
        <span>
          {s.biome}
          <small>
            DAY {s.day}
            {s.weather === 'Clear' ? '' : ' · ' + s.weather}
          </small>
        </span>
      </div>
      <Compass s={s} />
      <div className="task">
        <Rune name={survival ? 'beacon' : 'block'} />
        {survival ? objectives[s.progress] : 'Creative · ' + (s.flying ? 'Flying' : 'F to fly')}
      </div>
      <div className="reticle">{s.mining > 0 && <progress value={s.mining} max="1" />}</div>
      <div className="belt">
        <div className="itemName" key={s.selectedSlotIndex + ':' + item?.id}>
          {item ? label(item.id) + ammo : 'Empty hand'}
        </div>
        {survival && (
          <div className="gauges">
            <Gauge name="heart" value={s.health} />
            {s.oxygen < 20 && <Gauge name="air" value={s.oxygen} />}
            <Gauge name="haunch" value={s.hunger} />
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
        <Rune name="pack" size={23} />
        <kbd>E</kbd> Pack <kbd>B</kbd> Build
      </div>
      {s.showDebug && (
        <pre>
          {s.fps || '…'} FPS · {game.renderer.info.render.calls} calls · {game.chunkManager.chunks.size}{' '}
          chunks{'\n'}XYZ {s.posX} {s.posY} {s.posZ} · {s.weather} · {Math.round(game.scale * 100)}%{'\n'}
          {game.mobManager.mobs.length} creatures · {game.software ? 'Software WebGL' : 'WebGL 2'}
        </pre>
      )}
    </div>
  );
}
