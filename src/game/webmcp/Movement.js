// Feed the same physics steps used by WASD. Measure actual displacement so a
// wall stops an agent, and never leave a key held when a request is cancelled.
export class Movement {
  begin(game, { direction, distance = 2 }, { signal } = {}) {
    if (game.busy || this.active)
      return { success: false, message: 'Resume the game and finish any current move first.' };
    const physics = game.player.physics;
    if (direction === 'jump' && !physics.onGround && !physics.inWater && !physics.isFlying)
      return { success: false, message: 'Already in the air.' };
    const origin = physics.position.clone();
    const keys = { [direction]: true };
    let best = 0,
      stalled = 0;
    return new Promise((resolve) => {
      const cancel = () => finish(false, 'Movement interrupted.');
      const timer = setTimeout(cancel, 30000);
      const finish = (success, message) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        this.active = null;
        if (direction !== 'jump') physics.velocity.x = physics.velocity.z = 0;
        resolve({ success, message, distance: best, newPosition: { ...physics.position } });
      };
      signal?.addEventListener('abort', cancel, { once: true });
      this.active = {
        keys,
        cancel,
        after(dt) {
          if (direction === 'jump') return finish(true, 'Jumped.');
          const p = physics.position;
          const travel = Math.hypot(p.x - origin.x, p.z - origin.z);
          stalled = travel > best + 0.0001 ? 0 : stalled + dt;
          best = Math.max(best, travel);
          if (best >= Math.max(0.5, Math.min(20, distance)) - 0.01) finish(true, 'Moved ' + direction + '.');
          else if (stalled > 0.3) finish(false, 'Path blocked.');
        },
      };
    });
  }
}
