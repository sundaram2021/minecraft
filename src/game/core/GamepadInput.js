// Standard Gamepad API layout. All actions route through the same handlers
// as mouse and keyboard so cooldowns, focus and item wear remain identical.
const A = 1,
  B = 1 << 1,
  X = 1 << 2,
  Y = 1 << 3,
  LB = 1 << 4,
  RB = 1 << 5,
  LT = 1 << 6,
  RT = 1 << 7;
const START = 1 << 9,
  L3 = 1 << 10,
  R3 = 1 << 11,
  UP = 1 << 12,
  DOWN = 1 << 13,
  LEFT = 1 << 14,
  RIGHT = 1 << 15;

export function stick(x = 0, y = 0) {
  const radius = Math.hypot(x, y);
  if (!Number.isFinite(radius) || radius <= 0.16) return [0, 0];
  const gain = Math.min(1, (radius - 0.16) / 0.84) / radius;
  return [x * gain, y * gain];
}

export class GamepadInput {
  constructor(input) {
    this.input = input;
    this.previous = 0;
    this.index = -1;
    this.release();
  }
  release() {
    this.x = this.y = 0;
    this.mine = this.use = this.jump = this.sprint = this.sneak = false;
  }
  poll(dt) {
    if (document.hidden || (this.index >= 0 && !document.hasFocus())) {
      this.release();
      return;
    }
    let pads;
    try {
      pads = navigator.getGamepads?.();
    } catch {
      // Iframes can disable gamepad access via Permissions Policy.
      this.release();
      return;
    }
    const pad = pads?.[this.index] ?? pads?.find((p) => p?.connected && p.mapping === 'standard');
    if (this.index < 0 && (!pad || !document.hasFocus())) return;
    this.read(pad, dt);
  }
  read(pad, dt) {
    this.release();
    if (!pad?.connected || pad.mapping !== 'standard') {
      this.previous = 0;
      this.index = -1;
      return;
    }
    let held = 0;
    for (let i = 0; i < Math.min(16, pad.buttons.length); i++) {
      const b = pad.buttons[i];
      if (b.pressed || b.value > 0.5) held |= 1 << i;
    }
    const pressed = held & ~this.previous;
    this.previous = held;
    this.index = pad.index;
    const input = this.input;
    if (!input.active()) {
      if (pressed) input.onMenuPad?.(pressed);
      return;
    }
    if (pressed & START) return input.onPauseToggle();
    if (pressed & X) return input.onInventoryToggle();
    if (pressed & Y) return input.onBuildMenuToggle();
    if (pressed & R3) input.onFlyToggle();
    if (pressed & (LB | LEFT)) input.onHotbarSelect(-1, true);
    if (pressed & (RB | RIGHT)) input.onHotbarSelect(1, true);
    const [x, y] = stick(pad.axes[0], pad.axes[1]);
    this.x = x;
    this.y = y;
    const [lookX, lookY] = stick(pad.axes[2], pad.axes[3]);
    // Low deflection for precise aim, full deflection for a quick turn.
    const rate = 1500 * Math.min(dt, 0.1) * (0.35 + 0.65 * Math.hypot(lookX, lookY));
    input.mouseDeltaX += lookX * rate;
    input.mouseDeltaY += lookY * rate;
    this.jump = !!(held & A);
    this.sneak = !!(held & B);
    this.sprint = !!(held & L3);
    this.mine = !!(held & RT);
    this.use = !!(held & LT);
    if (pressed & (LT | RT)) input.beforeAction();
    if (pressed & RT) input.onLeftClick();
    if (pressed & LT && input.active()) input.onRightClick();
  }
}

// D-pad moves focus through the currently open game panel. No document-wide
// shortcuts or synthetic keyboard events, including on embedded pages.
export function navigatePanel(buttons, back) {
  const dialog = document.querySelector('.panel');
  const panel = dialog || document.querySelector('.menu');
  if (!panel) return;
  const controls = Array.from(
    panel.querySelectorAll('button:enabled,input[type=checkbox],input[type=range]'),
  );
  if (!controls.length) return;
  const focus = document.activeElement;
  const index = controls.indexOf(focus);
  if (buttons & (B | START)) {
    if (dialog) dialog.querySelector('button[aria-label="Close"]')?.click();
    else if (panel.classList.contains('paused')) back();
    else if (buttons & START) panel.querySelector('#start-game-btn')?.click();
    return;
  }
  if (buttons & A) {
    if (index >= 0) return focus.click();
    return (panel.querySelector('#start-game-btn:enabled,button.primary:enabled') || controls[0]).click();
  }
  if (!(buttons & (UP | DOWN | LEFT | RIGHT))) return;
  const step = buttons & (UP | LEFT) ? -1 : 1;
  if (index >= 0 && focus.type === 'range' && buttons & (LEFT | RIGHT)) {
    if (step < 0) focus.stepDown();
    else focus.stepUp();
    focus.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  controls[index < 0 ? 0 : (index + step + controls.length) % controls.length].focus();
}
