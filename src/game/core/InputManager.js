// Input Manager: Handles Keyboard, Mouse, Pointer Lock, Hotbar selection, and UI keys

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
      this.newCapture = this.isPointerLocked;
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
    keys.sprint ||= this.tapSprint;
    if (this.jumpUntil) {
      if (performance.now() < this.jumpUntil) keys.jump = true;
      this.jumpUntil = 0;
    }
    return keys;
  }

  resetTransientState() {
    this.taps.clear();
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

    // Movement keys
    if (code === 'KeyW' || code === 'ArrowUp') {
      const now = performance.now();
      this.tapSprint = now - this.lastForward < 260;
      this.lastForward = now;
      this.press('forward');
    }
    if (code === 'KeyS' || code === 'ArrowDown') this.press('backward');
    if (code === 'KeyA' || code === 'ArrowLeft') this.press('left');
    if (code === 'KeyD' || code === 'ArrowRight') this.press('right');
    if (code === 'Space') this.keys.jump = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.keys.sneak = true;
    if (code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyV') this.keys.sprint = true;
  }

  press(key) {
    this.keys[key] = true;
    this.taps.set(key, performance.now() + 160);
  }

  handleKeyUp(e) {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') this.tapSprint = this.keys.forward = false;
    if (code === 'KeyS' || code === 'ArrowDown') this.keys.backward = false;
    if (code === 'KeyA' || code === 'ArrowLeft') this.keys.left = false;
    if (code === 'KeyD' || code === 'ArrowRight') this.keys.right = false;
    if (code === 'Space') this.keys.jump = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.keys.sneak = false;
    if (code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyV') this.keys.sprint = false;
  }

  handleMouseMove(e) {
    if (!this.active() || (!this.isPointerLocked && e.target !== this.domElement)) return;
    if (!this.isPointerLocked && !(e.buttons & 1)) return;
    // Ignore the initial warp to the canvas center on pointer capture.
    if (this.newCapture && (Math.abs(e.movementX) > 150 || Math.abs(e.movementY) > 150)) {
      this.newCapture = false;
      return;
    }
    this.newCapture = false;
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
