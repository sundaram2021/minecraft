import test from 'node:test';
import assert from 'node:assert/strict';
import { InputManager } from '../src/game/core/InputManager.js';
import { stick } from '../src/game/core/GamepadInput.js';
import { PlayerPhysics } from '../src/game/physics/PlayerPhysics.js';

class TestInput extends InputManager {
  bindEvents() {}
  active() {
    return true;
  }
  started() {
    return true;
  }
}
test('a fast first look still turns after capture, even if earlier movement was zero', () => {
  const input = new TestInput();
  input.isPointerLocked = true;
  input.captureUntil = performance.now() - 1;
  input.handleMouseMove({ movementX: 367, movementY: -170 });
  assert.deepEqual(input.consumeMouseDelta(), { dx: 367, dy: -170 });
  assert.deepEqual(input.consumeMouseDelta(), { dx: 0, dy: 0 });
});

test('overlapping bindings survive independent releases and reset on blur', () => {
  const input = new TestInput();
  const down = (code) => input.handleKeyDown({ code, target: {} });
  down('KeyW');
  down('ArrowUp');
  down('ControlLeft');
  down('KeyV');
  input.sampleKeys();
  input.handleKeyUp({ code: 'KeyW' });
  input.handleKeyUp({ code: 'ControlLeft' });
  assert.ok(input.sampleKeys().forward && input.sampleKeys().sprint);
  input.resetTransientState();
  assert.equal(input.held.size, 0);
  assert.ok(!input.sampleKeys().forward && !input.sampleKeys().sprint);
});

test('standard pad ignores small drift, fires triggers once on press, and releases all axes', () => {
  const input = new TestInput(),
    pad = input.pad;
  const device = {
    mapping: 'standard',
    index: 1,
    connected: true,
    axes: [0.05, -0.07, 0.01, 0.1],
    buttons: Array.from({ length: 16 }, () => ({ value: 0 })),
  };
  const actions = [];
  input.beforeAction = () => actions.push('aim');
  input.onRightClick = () => actions.push('place');
  input.onLeftClick = () => actions.push('mine');
  const poll = () => pad.read(device, 1 / 60);
  poll();
  assert.deepEqual([pad.x, pad.y, input.mouseDeltaX, input.mouseDeltaY], [0, 0, 0, 0]);
  device.axes = [0, -0.58, 1, 0];
  device.buttons[6].value = 0.8;
  poll();
  poll();
  assert.deepEqual(actions, ['aim', 'place']);
  assert.ok(pad.use && !pad.mine);
  assert.ok(Math.abs(input.sampleKeys().axisY + 0.5) < 0.0001);
  assert.equal(input.consumeMouseDelta().dx, 50);
  device.buttons[6].value = 0;
  device.buttons[7].value = 1;
  poll();
  assert.deepEqual(actions, ['aim', 'place', 'aim', 'mine']);
  assert.ok(!pad.use && pad.mine);
  device.connected = false;
  poll();
  assert.equal(input.sampleKeys().axisY, 0);
  assert.ok(!pad.mine && !pad.use);
  assert.equal(pad.index, -1);
});

test('partial stick travel is proportional and mixed input cannot exceed full speed', () => {
  const speed = (x, y, forward = false) => {
    const p = new PlayerPhysics({ getBlock: () => 0 });
    p.isFlying = true;
    const [axisX, axisY] = stick(x, y);
    for (let i = 0; i < 45; i++) p.update(1 / 90, { axisX, axisY, forward }, 1.4);
    return Math.hypot(p.velocity.x, p.velocity.z);
  };
  assert.ok(Math.abs(speed(0.58, 0) - 6) < 0.001);
  assert.ok(Math.abs(speed(1, -1, true) - 12) < 0.001);
  assert.equal(speed(0.02, 0.1), 0);
});
