import { useEffect, useRef, useState } from 'react';
import { Game } from './game/core/Game.js';
import { Menu, Respawn } from './components/Title.jsx';
import { HUD } from './components/HUD.jsx';
import { BuildMenuUI, InventoryUI } from './components/InventoryUI.jsx';

export function App() {
  const container = useRef(null);
  const [game, setGame] = useState(null);
  const [state, update] = useState(null);
  const [error, fail] = useState(false);
  useEffect(() => {
    let engine;
    // Strict Mode can mount and unmount in the same task. Skip the discarded boot.
    const boot = requestAnimationFrame(() => {
      try {
        engine = new Game(container.current, update);
        setGame(engine);
      } catch (err) {
        console.error(err);
        fail(true);
      }
    });
    return () => {
      cancelAnimationFrame(boot);
      engine?.dispose();
    };
  }, []);
  if (error)
    return (
      <main className="veil">
        <p>Could not start 3D rendering. Enable WebGL 2 and reload.</p>
      </main>
    );
  return (
    <>
      <div ref={container} className="viewport" />
      {!state?.started || state.isPaused ? (
        <Menu game={game} state={state} />
      ) : state.health <= 0 ? (
        <Respawn game={game} state={state} />
      ) : state.isBuildMenuOpen ? (
        <BuildMenuUI game={game} />
      ) : state.isInventoryOpen || state.isChestOpen || state.isFurnaceOpen || state.isCraftingTableOpen ? (
        <InventoryUI game={game} state={state} />
      ) : (
        <HUD game={game} state={state} />
      )}
    </>
  );
}
export default App;
