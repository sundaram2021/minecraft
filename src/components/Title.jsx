import { Rune } from './Rune.jsx';
import { itemAtlas } from '../game/crafting/ItemAtlas.js';
import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  X,
  Save,
  Download,
  Upload,
  RotateCcw,
  Pause,
} from 'lucide-react';
import { sound } from '../game/audio/SoundSynthesizer.js';
import { worldStorage } from '../game/storage/WorldStorage.js';

// Hand-lettered block capitals. One path for each glyph, with stepped bevels.
const letters = {
  W: 'M0 0h2v6h1V3h2v3h1V0h2v8H7v1H5V7H3v2H1V8H0Z',
  I: 'M0 0h4v2H3v5h1v2H0V7h1V2H0Z',
  L: 'M0 0h2v7h4v2H0Z',
  D: 'M0 0h5v1h1v1h1v5H6v1H5v1H0ZM2 2v5h2V6h1V3H4V2Z',
  G: 'M1 0h5v1h1v2H5V2H2v5h3V6H4V4h3v4H6v1H1V8H0V1h1Z',
  H: 'M0 0h2v3.5h3V0h2v9H5V5.5H2V9H0Z',
  T: 'M0 0h7v2H4.5v7h-2V2H0Z',
};
function Wordmark() {
  return (
    <svg className="wordmark" role="img" aria-label="Wildlight" viewBox="-2 -2 69 15">
      <defs>
        <linearGradient id="face" x2="0" y2="1">
          <stop stopColor="#fffdef" />
          <stop offset=".48" stopColor="#ffefb7" />
          <stop offset=".49" stopColor="#ffdf89" />
          <stop offset="1" stopColor="#ffb843" />
        </linearGradient>
        <pattern id="grain" width="6" height="5" patternUnits="userSpaceOnUse">
          <path fill="#fffbce" opacity=".52" d="M0 4h2v.42H0zM4 2h1v.45H4Z" />
          <path fill="#a44d26" opacity=".2" d="M2 3h1v.44H2zM4 0h2v.3H4Z" />
        </pattern>
        <g id="title" fillRule="evenodd">
          {[...'WILDLIGHT'].map((letter, i) => (
            <path
              transform={`translate(${[0, 9, 14, 21, 29, 36, 41, 49, 57][i]},0)`}
              d={letters[letter]}
              key={i}
            />
          ))}
        </g>
      </defs>
      {[1.65, 0.9, 0].map((y) => (
        <use key={y} href="#title" y={y} fill="#202637" stroke="#1c2330" strokeWidth="1.25" />
      ))}
      {[1.4, 1, 0.6].map((y) => (
        <use key={y} href="#title" y={y} fill="#8c4935" />
      ))}
      <use href="#title" y=".27" fill="#cf7430" />
      <use href="#title" fill="url(#face)" />
      <use href="#title" fill="url(#grain)" />
      <path fill="#fffce8" d="M-1 -1h1v1h-1zM46 -2h1v1h-1zM65 5h1v1h-1z" />
    </svg>
  );
}

const controls = [
  ['W A S D', 'Move'],
  ['Mouse', 'Look around'],
  ['Space', 'Jump / swim up'],
  ['V / Shift', 'Sprint / sneak'],
  ['Left click', 'Hold to mine or attack'],
  ['Right click', 'Place, use or eat'],
  ['Wheel / 1–9', 'Select a slot'],
  ['Middle click', 'Pick block'],
  ['E', 'Pack & recipes'],
  ['Q', 'Drop one'],
  ['B / R', 'Build / undo'],
  ['F', 'Creative flight'],
  ['Esc', 'Pause / resume'],
  ['F3', 'Performance'],
];
export function Panel({ title, icon, close, children, wide = false }) {
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className={'panel' + (wide ? ' wide' : '')} role="dialog" aria-label={title}>
        <header>
          {icon}
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function Menu({ game, state: s }) {
  const [mode, setMode] = useState(null);
  const [page, setPage] = useState('');
  const [note, setNote] = useState('');
  const [, refresh] = useState(0);
  const update = () => refresh((n) => n + 1);
  const current = mode || s?.gameMode || 'survival';
  const paused = s?.isPaused;
  const close = () => {
    setPage('');
    setNote('');
  };
  const open = (name) => {
    sound.playClick();
    setPage(name);
  };
  const start = () => {
    sound.playClick();
    if (paused) game.closeModals();
    else game.start(current);
  };
  const toggle = () => {
    sound.playClick();
    const next = current === 'creative' ? 'survival' : 'creative';
    setMode(next);
    if (paused) {
      game.setting('mode', next);
    }
  };
  useEffect(() => {
    const handle = (e) => {
      if (e.repeat || e.target.closest?.('input,button') || paused || !s?.ready) return;
      if (page) {
        if (e.code === 'Escape') setPage('');
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        start();
      }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') toggle();
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
  const slider = (name, value, min, max, step, change) => (
    <label>
      {name}
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          change(+e.target.value);
          update();
        }}
      />
      <output>{value}</output>
    </label>
  );
  const cc = game?.cameraController;
  const full = !!document.fullscreenElement;
  return (
    <>
      {!paused && (
        <div className="titleScene">
          <div className="corner status">
            <Rune name="link" size={16} />
            <i />
            WebMCP {s?.tools ? 'ready' : 'starting'}
          </div>
          <div className="corner utilities">
            <button
              className="icon"
              aria-label={sound.muted ? 'Unmute' : 'Mute'}
              onClick={() => {
                sound.setMuted(!sound.muted);
                sound.playClick();
                update();
              }}
            >
              {sound.muted ? <VolumeX /> : <Volume2 />}
            </button>
            {document.fullscreenEnabled && (
              <button
                className="icon"
                aria-label="Toggle fullscreen"
                onClick={async () => {
                  if (full) await document.exitFullscreen();
                  else await document.documentElement.requestFullscreen();
                  update();
                }}
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            )}
          </div>
          <div className="brand">
            <div className="crest">
              <svg viewBox="0 0 127 26" shapeRendering="crispEdges" aria-hidden="true">
                <path
                  fill="#221928"
                  d="M29 19h10v-3h7v-3h7V9h5V6h3V1h5v5h3v3h5v4h7v3h8v3h10v3H70v3H57v-3H29Z"
                />
                <g fill="#f9b954">
                  <path d="M2 20h33v-2h10v-2h6v-2h4v-2h3v4h-3v2h-5v2H39v1H2ZM125 20H92v-2H82v-2h-6v-2h-4v-2h-3v4h3v2h5v2h11v1h37Z" />
                </g>
                <path fill="#247577" d="M62 3h3v5h3v3h3v3h2v4h-4v3h-3v3h-5v-3h-3v-3h-4v-4h2v-3h3V8h3Z" />
                <path fill="#77ffe1" d="M63 4h1v6h3v3h3v2h-3v3h-2v3h-3v-3h-2v-3h-3v-2h3v-3h3Z" />
                <path fill="#ffffdd" d="M63 9h1v3h2v2h-2v3h-1v-3h-2v-2h2Z" />
              </svg>
            </div>
            <Wordmark />
            <div className="subtitle">Beacon Valley</div>
          </div>
        </div>
      )}
      <div className={'menu' + (paused ? ' paused' : '')}>
        {paused && (
          <h1>
            <Pause /> Paused
          </h1>
        )}
        {s?.saveError && <small>Save unavailable. Export a backup from Settings.</small>}
        <button id="start-game-btn" className="primary" disabled={!s?.ready} onClick={start}>
          <Rune name="play" />
          {!s?.ready ? 'Loading terrain…' : paused ? 'Resume' : s.hasSave ? 'Continue' : 'Play World'}
        </button>
        <button className="mode" aria-label={'Switch mode, currently ' + current} onClick={toggle}>
          <ChevronLeft />
          <span>
            {current === 'creative' ? (
              <Rune name="block" />
            ) : (
              <img className="modeIcon" alt="" src={itemAtlas.getItemIcon('iron_pickaxe')} />
            )}
            {current}
          </span>
          <ChevronRight />
        </button>
        <div className="row">
          <button onClick={() => open('controls')}>
            <Rune name="book" /> Controls
          </button>
          <button disabled={!game} onClick={() => open('settings')}>
            <Rune name="gear" /> Settings
          </button>
        </div>
        {paused && (
          <button
            onClick={async () =>
              setNote((await game.autoSave()) ? 'World saved' : 'Save failed. Export from Settings.')
            }
          >
            <Save /> Save world
          </button>
        )}
        {note && !page && <small role="status">{note}</small>}
      </div>
      {page === 'controls' && (
        <Panel title="Controls" icon={<Rune name="book" />} close={close}>
          <div className="keys">
            {controls.map(([key, text]) => (
              <div key={key}>
                <kbd>{key}</kbd>
                {text}
              </div>
            ))}
          </div>
          <p>
            Double-tap W to sprint. Gather logs and press E to craft planks. Build a table, place it and
            right-click it to craft stronger tools. In Creative, choose blocks in your pack and use Space or
            Shift to fly up or down.
          </p>
          <p>Controller · Move and look with the sticks. Press the left stick to sprint and the right stick to toggle flight in Creative. A jumps, B sneaks, X opens the pack and Y opens builds. Use RT to mine, LT to place and the bumpers to change slots. Start pauses. Use the D-pad and A in menus.</p>
        </Panel>
      )}
      {page === 'settings' && (
        <Panel title="Settings" icon={<Rune name="gear" />} close={close}>
          <div className="options">
            {slider('View distance', game.chunkManager.renderDistance, 3, 8, 1, (n) =>
              game.setting('distance', n),
            )}
            {slider('Field of view', cc.baseFov, 55, 95, 1, (n) => game.setting('fov', n))}
            {slider('Sensitivity', Math.round(cc.sensitivity * 10000), 5, 55, 1, (n) =>
              game.setting('sensitivity', n),
            )}
            {slider('Sound', Math.round(sound.masterVolume * 100), 0, 100, 1, (n) =>
              sound.setVolume(n / 100, sound.sfxVolume, sound.musicVolume),
            )}
            {slider('Ambience', Math.round(sound.musicVolume * 100), 0, 100, 1, (n) =>
              sound.setVolume(sound.masterVolume, sound.sfxVolume, n / 100),
            )}
            {[
              ['Head bob', cc.enableBobbing, (v) => game.setting('bob', v)],
              ['Sound effects', sound.actionEnabled, (v) => sound.setActionEnabled(v)],
              ['Environment', sound.ambientEnabled, (v) => sound.setAmbientEnabled(v)],
              ['Auto resolution', game.autoQuality, (v) => game.setting('auto', v)],
              ['Sun shadows', game.renderer.shadowMap.enabled, (v) => game.setting('shadows', v)],
            ].map(([key, value, set]) => (
              <label key={key}>
                {key}
                <input
                  type="checkbox"
                  checked={value}
                  onChange={() => {
                    set(!value);
                    update();
                  }}
                />
              </label>
            ))}
          </div>
          {paused && (
            <div className="row">
              <button onClick={() => worldStorage.exportToJson(game.snapshot(), 'wildlight.json')}>
                <Download /> Export
              </button>
              <button onClick={() => document.getElementById('save-file').click()}>
                <Upload /> Import
              </button>
              <input
                hidden
                type="file"
                id="save-file"
                accept=".json"
                onChange={async (e) => {
                  try {
                    const data = JSON.parse(await e.target.files[0].text());
                    game.loadSaveData(data);
                    setMode(data.gameMode);
                    setNote('World loaded');
                  } catch {
                    setNote('Could not load this world file.');
                  }
                }}
              />
            </div>
          )}
          {note && <p>{note}</p>}
        </Panel>
      )}
    </>
  );
}
export function Respawn({ game, state }) {
  return (
    <div className="veil">
      <div className="panel small">
        <h2>Journey interrupted</h2>
        <p>
          {state.cause} · Day {state.day}
        </p>
        <button
          className="primary"
          onClick={() => {
            game.spawn();
            game.closeModals();
          }}
        >
          <RotateCcw /> Return to camp
        </button>
        <p>You keep your pack and builds.</p>
      </div>
    </div>
  );
}
