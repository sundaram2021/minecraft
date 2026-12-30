import { GamepadInput, navigatePanel } from './GamepadInput.js';
// Input Manager: Handles Keyboard, Mouse, Pointer Lock, Hotbar selection, and UI keys

const movement = new Map(
  Object.entries({
    KeyW: 'forward',
    ArrowUp: 'forward',
    KeyA: 'left',
    ArrowLeft: 'left',
    KeyD: 'right',
    ArrowRight: 'right',
    KeyS: 'backward',
    ArrowDown: 'backward',
    Space: 'jump',
    ShiftLeft: 'sneak',
    ShiftRight: 'sneak',
    ControlLeft: 'sprint',
    ControlRight: 'sprint',
    KeyV: 'sprint',
  }),
);

export class InputManager {
  constructor(domElement) {
    this.domElement = domElement;

    // Movement state
    this.keys = {
      forward: false, // W / ArrowUp
      backward: false, // S / ArrowDown
      left: false, // A / ArrowLeft
      right: false, // D / ArrowRight
      jump: false, // Space
      sneak: false, // Shift
      sprint: false, // Ctrl or V
    };

    // Mouse state
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.mouseButtons = {
      left: false,
      right: false,
      middle: false,
    };

    // Action Triggers / Callbacks
    this.onInventoryToggle = null; // 'E' key
    this.onDebugToggle = null; // 'F3' key
    this.onPauseToggle = null; // 'Esc' key
    this.onHotbarSelect = null; // Numbers 1-9 & Mouse wheel
    this.onToolCycle = null; // Shift + left/right arrows
    this.onFlyToggle = null; // Double space or F in creative
    this.onBuildMenuToggle = null; // B key
    this.onLeftClick = null;
    this.onRightClick = null;
    this.onMiddleClick = null;

    this.isPointerLocked = false;
    this.lastSpaceTime = -Infinity;
    this.lastForward = -Infinity;
    this.tapSprint = false;
    this.jumpUntil = 0;
    this.sampled = {};
    this.taps = new Map();
    this.held = new Set();

    this.pad = new GamepadInput(this);
    this.onMenuPad = (buttons) => navigatePanel(buttons, () => this.onPauseToggle());
    this.bindEvents();
  }

  bindEvents() {
    this.abort = new AbortController();
    const listen = (target, type, fn) =>
      target.addEventListener(type, fn, { signal: this.abort.signal, passive: false });
    listen(window, 'keydown', (e) => this.handleKeyDown(e));
    listen(window, 'keyup', (e) => this.handleKeyUp(e));
    listen(window, 'mousemove', (e) => this.handleMouseMove(e));
    listen(window, 'mousedown', (e) => this.handleMouseDown(e));
    listen(window, 'mouseup', (e) => this.handleMouseUp(e));
    listen(window, 'wheel', (e) => this.handleWheel(e));
    listen(this.domElement, 'contextmenu', (e) => e.preventDefault());
    listen(document, 'pointerlockchange', () => {
      this.isPointerLocked = document.pointerLockElement === this.domElement;
      this.captureUntil = this.isPointerLocked ? performance.now() + 50 : 0;
      if (!this.isPointerLocked) {
        this.resetTransientState();
        if (this.active?.()) this.onPauseToggle();
      }
    });
    listen(window, 'blur', () => this.resetTransientState());
    listen(document, 'visibilitychange', () => {
      if (document.hidden) this.resetTransientState();
    });
  }

  dispose() {
    this.abort.abort();
    this.exitPointerLock();
  }

  requestPointerLock() {
    if (this.domElement && !this.isPointerLocked && document.body.contains(this.domElement)) {
      try {
        const p = this.domElement.requestPointerLock();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      } catch {
        // Canvas drag still works when pointer capture is unavailable.
      }
    }
  }

  exitPointerLock() {
    this.resetTransientState();
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    } catch {}
  }

  sampleKeys() {
    const keys = this.sampled;
    Object.assign(keys, this.keys);
    // A tap may begin and finish between display frames. Keep one
    // physics step of it, without latching the key after release.
    if (this.taps.size) {
      const now = performance.now();
      for (const [key, until] of this.taps) if (now < until) keys[key] = true;
      this.taps.clear();
    }
    if (this.pad.index >= 0) {
      keys.axisX = this.pad.x;
      keys.axisY = this.pad.y;
      keys.jump ||= this.pad.jump;
      keys.sneak ||= this.pad.sneak;
      keys.sprint ||= this.pad.sprint;
    } else if ('axisX' in keys) {
      keys.axisX = keys.axisY = 0;
    }
    keys.sprint ||= this.tapSprint;
    if (this.jumpUntil) {
      if (performance.now() < this.jumpUntil) keys.jump = true;
      this.jumpUntil = 0;
    }
    return keys;
  }

  resetTransientState() {
    this.pad.release();
    this.taps.clear();
    this.held.clear();
    this.tapSprint = false;
    this.jumpUntil = 0;
    this.lastForward = this.lastSpaceTime = -Infinity;
    Object.keys(this.keys).forEach((key) => {
      this.keys[key] = false;
    });
    Object.keys(this.mouseButtons).forEach((button) => {
      this.mouseButtons[button] = false;
    });
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
  }

  handleKeyDown(e) {
    const code = e.code;
    if (!this.started?.() || e.repeat || e.metaKey || e.altKey) return;
    if (
      code !== 'Escape' &&
      (e.target.matches?.('input, textarea') || (!this.active() && !['KeyE', 'KeyB'].includes(code)))
    )
      return;
    if (code === 'KeyQ') {
      this.onDrop?.();
      return;
    }
    if (code === 'KeyR') {
      this.onUndo?.();
      return;
    }

    // F3 toggle debug
    if (code === 'F3') {
      e.preventDefault();
      if (this.onDebugToggle) this.onDebugToggle();
      return;
    }

    // Inventory 'E'
    if (code === 'KeyE') {
      if (this.onInventoryToggle) this.onInventoryToggle();
      return;
    }

    // Build Menu 'B'
    if (code === 'KeyB') {
      if (this.onBuildMenuToggle) this.onBuildMenuToggle();
      return;
    }

    // Pause / Escape
    if (code === 'Escape') {
      if (this.onPauseToggle) this.onPauseToggle();
      return;
    }

    // Tool cycle: Shift + left/right arrow changes the selected tool.
    if (e.shiftKey && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      e.preventDefault();
      if (this.onToolCycle) this.onToolCycle(code === 'ArrowRight' ? 1 : -1);
      return;
    }

    // Hotbar keys 1-9
    if (/^(Digit|Numpad)[1-9]$/.test(code)) {
      const slotIndex = Number(code.at(-1)) - 1;
      if (this.onHotbarSelect) this.onHotbarSelect(slotIndex);
      return;
    }

    // Explicit flight toggle for keyboard layouts where double-space is unreliable.
    if (code === 'KeyF') {
      e.preventDefault();
      if (this.onFlyToggle) this.onFlyToggle();
      return;
    }

    // Double tap space for flight toggle
    if (code === 'Space') {
      const now = performance.now();
      if (now - this.lastSpaceTime < 300) {
        if (this.onFlyToggle) this.onFlyToggle();
      }
      this.lastSpaceTime = now;
      this.jumpUntil = now + 180;
    }

    const key = movement.get(code);
    if (!key) return;
    this.held.add(code);
    if (key === 'forward' && !this.keys.forward) {
      const now = performance.now();
      this.tapSprint = now - this.lastForward < 260;
      this.lastForward = now;
    }
    if (['forward', 'backward', 'left', 'right'].includes(key)) this.press(key);
    else this.keys[key] = true;
  }

  press(key) {
    this.keys[key] = true;
    this.taps.set(key, performance.now() + 160);
  }

  handleKeyUp(e) {
    const key = movement.get(e.code);
    if (!key) return;
    this.held.delete(e.code);
    // Releasing one binding must not cancel a second held binding.
    for (const code of this.held) if (movement.get(code) === key) return;
    this.keys[key] = false;
    if (key === 'forward') this.tapSprint = false;
  }

  handleMouseMove(e) {
    if (!this.active() || (!this.isPointerLocked && e.target !== this.domElement)) return;
    if (!this.isPointerLocked && !(e.buttons & 1)) return;
    // Ignore the initial warp to the canvas center on pointer capture.
    const recent = performance.now() < this.captureUntil;
    this.captureUntil = 0;
    if (
      recent &&
      Math.abs(e.clientX - innerWidth / 2) < 2 &&
      Math.abs(e.clientY - innerHeight / 2) < 2 &&
      (Math.abs(e.movementX) > 150 || Math.abs(e.movementY) > 150)
    )
      return;
    this.mouseDeltaX += e.movementX || 0;
    this.mouseDeltaY += e.movementY || 0;
  }

  handleMouseDown(e) {
    if (!this.active()) return;
    // UI owns clicks while the canvas is not locked. Never steal a modal click
    // by requesting pointer lock from a document-level mouse listener.
    if (!this.isPointerLocked) {
      if (e.target !== this.domElement) return;
      this.requestPointerLock();
    }

    this.beforeAction?.();
    if (e.button === 0) {
      this.mouseButtons.left = true;
      if (this.onLeftClick) this.onLeftClick();
    } else if (e.button === 2) {
      this.mouseButtons.right = true;
      if (this.onRightClick) this.onRightClick();
    } else if (e.button === 1) {
      this.mouseButtons.middle = true;
      if (this.onMiddleClick) this.onMiddleClick();
    }
  }

  handleMouseUp(e) {
    if (e.button === 0) this.mouseButtons.left = false;
    if (e.button === 2) this.mouseButtons.right = false;
    if (e.button === 1) this.mouseButtons.middle = false;
  }

  handleWheel(e) {
    if (!this.active() || (!this.isPointerLocked && e.target !== this.domElement)) return;
    e.preventDefault();
    const delta = Math.sign(e.deltaY);
    if (this.onHotbarSelect) {
      this.onHotbarSelect(delta, true); // relative delta
    }
  }

  consumeMouseDelta() {
    const dx = this.mouseDeltaX;
    const dy = this.mouseDeltaY;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return { dx, dy };
  }
}
