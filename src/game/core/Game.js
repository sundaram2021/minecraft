import { Movement } from '../webmcp/Movement.js';
import { Arrows } from '../entities/Arrows.js';
import { WaterFlow } from '../world/WaterFlow.js';
import { save, restore, snapshot, validSave } from './Session.js';
import { craft, keyOf, stack } from '../crafting/Inventory.js';
import { RECIPES } from '../crafting/Recipes.js';
import * as THREE from 'three';
import { SimplexNoise } from '../world/SimplexNoise.js';
import { BiomeGenerator } from '../world/BiomeGenerator.js';
import { WorldGen } from '../world/WorldGen.js';
import { ChunkManager } from '../world/ChunkManager.js';
import { Skybox } from '../world/../lighting/Skybox.js';
import { LightEngine } from '../lighting/LightEngine.js';
import { ParticleEngine } from '../particles/ParticleEngine.js';
import { Raycaster } from '../physics/Raycaster.js';
import { Player } from '../entities/Player.js';
import { ItemDrop } from '../entities/ItemDrop.js';
import { MobManager } from '../entities/MobManager.js';
import { CameraController } from './CameraController.js';
import { InputManager } from './InputManager.js';
import { HandViewModel } from './HandViewModel.js';
import { sound } from '../audio/SoundSynthesizer.js';
import { worldStorage } from '../storage/WorldStorage.js';
import { BLOCKS, getBlockDef } from '../world/Blocks.js';
import { furnaceManager } from '../world/FurnaceManager.js';
import { chestManager } from '../world/ChestManager.js';
import { Weather } from '../world/Weather.js';
import { StructureBuilder } from '../world/StructureBuilder.js';
import { setupWebMCP } from '../webmcp/WebMCPPolyfill.js';
import { registerMinecraftWebMCPTools } from '../webmcp/MinecraftWebMCPTools.js';

export class Game {
  constructor(canvasContainer, uiCallback) {
    this.container = canvasContainer;
    this.onUIUpdate = uiCallback; // Sends state changes to React HUD
    window.game = this; // Expose globally for interactive control

    // Scene & Renderer Setup
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.scene.add(this.camera);

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!context) throw Error('WebGL 2 required');
    this.renderer = new THREE.WebGLRenderer({ canvas, context });
    this.renderer.setSize(innerWidth, innerHeight);
    this.scale = 1;
    this.autoQuality = false;
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.software =
      info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));

    this.renderer.shadowMap.enabled = !this.software;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.container.appendChild(this.renderer.domElement);

    // Core Systems
    this.noise = new SimplexNoise(1337);
    this.biomeGen = new BiomeGenerator(this.noise);
    this.worldGen = new WorldGen(this.noise, this.biomeGen);
    this.chunkManager = new ChunkManager(this.scene, this.worldGen, this.software);

    this.skybox = new Skybox(this.scene);
    this.lightEngine = new LightEngine(this.scene);
    this.particleEngine = new ParticleEngine(this.scene);

    this.player = new Player(this.chunkManager);
    this.raycaster = new Raycaster(this.scene, this.chunkManager);

    this.cameraController = new CameraController(this.camera);
    this.inputManager = new InputManager(this.renderer.domElement);
    this.handViewModel = new HandViewModel(this.camera);

    this.itemDrops = [];
    this.mobManager = new MobManager(
      this.scene,
      this.chunkManager,
      this.particleEngine,
      (id, count, x, y, z) => this.spawnItemDrop(id, count, x, y, z),
    );

    this.arrows = new Arrows(this.scene, this.chunkManager, this.mobManager);
    this.mobManager.arrows = this.arrows;

    // Mining / Breaking state
    this.miningTarget = null;
    this.miningProgress = 0;
    this.miningTimer = 0;
    this.attackCooldown = 0;
    this.structureBuildTimer = null;

    // Performance Stats
    this.fps = 0;
    this.frameCount = 0;
    this.fpsTimer = performance.now();

    // Modals & UI states
    this.isPaused = false;
    this.isInventoryOpen = false;
    this.isCraftingTableOpen = false;
    this.isFurnaceOpen = false;
    this.isChestOpen = false;
    this.isBuildMenuOpen = false;
    this.modelContext = null;
    this.furnacePos = null;
    this.chestPos = null;
    this.showDebug = false;
    this.weather = new Weather(this.scene);
    this.lavaHurtTimer = 0;

    // Game loop timing
    this.lastTime = performance.now();
    this.isRunning = false;

    this.day = 1;
    this.progress = 0;
    this.movement = new Movement();
    this.crops = new Map();
    this.water = new WaterFlow(this.chunkManager);
    this.started = false;
    this.ready = false;
    this.events = new AbortController();
    this.init();
  }

  async init() {
    const { signal } = this.events;
    this.setupInputHandlers();
    window.addEventListener('resize', () => this.handleResize(), { signal });
    window.addEventListener('pagehide', () => this.autoSave(), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.autoSave();
      },
      { signal },
    );
    this.chunkManager.onLoad = (chunk) => this.lightEngine.load(chunk);
    this.chunkManager.onUnload = (chunk) => this.lightEngine.unload(chunk);
    this.chunkManager.onChange = (x, y, z, old, id) => {
      this.water.changed(x, y, z, old, id);
      if (old === BLOCKS.TORCH || old === BLOCKS.SIGNAL_LAMP) this.lightEngine.removeTorch(x, y, z);
      if (id === BLOCKS.TORCH || id === BLOCKS.SIGNAL_LAMP) this.lightEngine.addTorch(x, y, z);
      if (id === BLOCKS.SPROUT || id === BLOCKS.YOUNG_WHEAT) this.crops.set([x, y, z].join(), 24);
      else if (this.crops.size) this.crops.delete([x, y, z].join());
      if (id === BLOCKS.SIGNAL_LAMP && Math.hypot(x - 20, z + 38) < 5 && y >= 74 && y < 95) this.progress = 7;
      if (
        old === BLOCKS.FARMLAND &&
        [BLOCKS.SPROUT, BLOCKS.YOUNG_WHEAT, BLOCKS.WHEAT].includes(this.chunkManager.getBlock(x, y + 1, z))
      )
        this.chunkManager.setBlock(x, y + 1, z, BLOCKS.AIR);
      this.renderer.shadowMap.needsUpdate = true;
    };
    let data;
    try {
      data = await worldStorage.loadWorld('autosave');
    } catch {
      this.saveError = true;
    }
    if (signal.aborted) return;
    if (data && validSave(data)) {
      restore(this, data);
      this.hasSave = true;
    } else {
      if (data) this.saveError = true;
      this.spawn();
      for (const [type, x, z] of [
        ['fox', 2.39, -2.92],
        ['sheep', 4.67, -3.66],
        ['chicken', 0.63, -3.53],
        ['cow', -7, 1],
        ['stag', 8, -9],
      ]) {
        this.chunkManager.loadChunk(Math.floor(x / 16), Math.floor(z / 16));
        const mob = this.mobManager.spawnMob(
          type,
          x,
          this.worldGen.getHeight(Math.floor(x), Math.floor(z)) + 1,
          z,
        );
        mob.yaw = type === 'fox' ? 2.42 : 2.1;
        mob.group.rotation.y = mob.yaw;
      }
    }
    this.initWebMCP();
    this.interval = setInterval(() => this.autoSave(), 30000);
    this.isRunning = true;
    this.lastTime = performance.now();
    this.broadcastUI();
    this.frame = requestAnimationFrame((t) => this.loop(t));
  }

  spawn() {
    const cm = this.chunkManager;
    cm.loadChunk(0, 0);
    let y = 127;
    while (y > 0 && !getBlockDef(cm.getBlock(0, y, 0)).solid) y--;
    this.player.respawn(new THREE.Vector3(0.5, Math.max(63, y + 1), 0.5));
    if (!this.started) this.player.hurtTimer = 0;
    this.cameraController.pitch = -0.024;
    this.cameraController.yaw = 0.095;
    this.cameraController.updateLook(0, 0);
    cm.update(this.player.physics.position);
  }

  start(mode = this.player.gameMode, lock = true) {
    if (!['creative', 'survival'].includes(mode)) return;
    if (!this.started && !this.hasSave && mode === 'creative') {
      this.player.inventory.fill(null);
      this.player.inventory.splice(
        0,
        9,
        ...[
          BLOCKS.OAK_PLANKS,
          BLOCKS.STONE_BRICKS,
          BLOCKS.GLASS,
          BLOCKS.OAK_LOG,
          BLOCKS.SIGNAL_LAMP,
          BLOCKS.WATER,
          BLOCKS.TORCH,
          'diamond_pickaxe',
          'diamond_sword',
        ].map((id) => stack(id, 64)),
      );
    }
    this.player.gameMode = mode;
    if (mode === 'survival') this.player.physics.isFlying = false;
    this.started = true;
    this.isPaused = false;
    this.frameCount = 0;
    this.fpsTimer = performance.now();
    this.lastTime = performance.now();
    if (lock) this.inputManager.requestPointerLock();
    this.broadcastUI();
  }

  get busy() {
    return (
      !this.started ||
      this.player.health <= 0 ||
      this.isPaused ||
      this.isInventoryOpen ||
      this.isCraftingTableOpen ||
      this.isChestOpen ||
      this.isFurnaceOpen ||
      this.isBuildMenuOpen
    );
  }

  craft(index, times = 1, station = null) {
    const recipe = RECIPES[index];
    const target =
      station ||
      this.raycaster.castRay(this.player.physics.getEyePosition(), this.cameraController.getForwardVector())
        .blockPos;
    const table =
      target &&
      this.player.physics.getEyePosition().distanceTo(target) < 6.5 &&
      this.chunkManager.getBlock(target.x, target.y, target.z) === BLOCKS.CRAFTING_TABLE;
    if (!craft(this.player.inventory, recipe, !!table, times))
      return { success: false, message: 'Check ingredients, pack space and crafting table.' };
    sound.playItemPickup();
    this.broadcastUI();
    return { success: true, item: keyOf(recipe.result.id), count: recipe.result.count * times };
  }

  drop() {
    const p = this.player,
      slot = p.getSelectedSlot();
    if (!slot) return false;
    const pos = p.physics.getEyePosition();
    const d = this.cameraController.getForwardVector();
    const drop = this.spawnItemDrop(slot.id, 1, pos.x, pos.y, pos.z, slot);
    drop.velocity.copy(d).multiplyScalar(5);
    drop.age = -0.45;
    if (--slot.count === 0) p.inventory[p.selectedHotbarIndex] = null;
    this.broadcastUI();
    return true;
  }

  cancelBuild() {
    clearInterval(this.structureBuildTimer);
    this.structureBuildTimer = null;
  }

  async initWebMCP() {
    try {
      const modelContext = setupWebMCP();
      await registerMinecraftWebMCPTools(modelContext, this);
      this.modelContext = modelContext;
      this.broadcastUI();
    } catch (err) {
      console.error('[WebMCP] Error initializing WebMCP tools:', err);
    }
  }

  setupInputHandlers() {
    const input = this.inputManager;
    input.active = () => !this.busy;
    input.started = () => this.started && this.player.health > 0;
    input.onDrop = () => this.drop();
    input.onUndo = () => window.webmcp?.callTool('undo_last_build');
    input.onMiddleClick = () => {
      const hit = this.raycaster.castRay(
        this.player.physics.getEyePosition(),
        this.cameraController.getForwardVector(),
      );
      if (!hit.hit) return;
      const p = this.player;
      const index = p.inventory.findIndex((s) => s?.id === hit.blockId);
      if (index >= 0 && index < 9) input.onHotbarSelect(index);
      else if (p.gameMode === 'creative') {
        p.inventory[p.selectedHotbarIndex] = stack(hit.blockId, 64);
        this.broadcastUI();
      }
    };

    // 'E' Key: Toggle Inventory
    this.inputManager.onInventoryToggle = () => {
      if (this.isPaused) return;
      if (this.isBuildMenuOpen || this.isCraftingTableOpen || this.isFurnaceOpen || this.isChestOpen) {
        this.closeModals();
        return;
      }
      this.isInventoryOpen = !this.isInventoryOpen;
      if (this.isInventoryOpen) {
        this.inputManager.exitPointerLock();
      } else {
        this.inputManager.requestPointerLock();
      }
      this.broadcastUI();
    };

    // 'B' Key: Toggle Quick Build Menu
    this.inputManager.onBuildMenuToggle = () => this.toggleBuildMenu();

    // Public UI action: keep HUD button and keyboard shortcut on one path.
    this.toggleBuildMenu = () => {
      if (
        this.isInventoryOpen ||
        this.isCraftingTableOpen ||
        this.isFurnaceOpen ||
        this.isChestOpen ||
        this.isPaused
      )
        return;
      this.isBuildMenuOpen = !this.isBuildMenuOpen;
      if (this.isBuildMenuOpen) this.inputManager.exitPointerLock();
      else this.inputManager.requestPointerLock();
      this.broadcastUI();
    };

    // 'F3' Key: Toggle Debug
    this.inputManager.onDebugToggle = () => {
      this.showDebug = !this.showDebug;
      this.broadcastUI();
    };

    // 'Esc' Key: Pause Menu
    this.inputManager.onPauseToggle = () => {
      if (
        this.isInventoryOpen ||
        this.isBuildMenuOpen ||
        this.isCraftingTableOpen ||
        this.isFurnaceOpen ||
        this.isChestOpen
      ) {
        this.closeModals();
        return;
      }
      this.isPaused = !this.isPaused;
      if (this.isPaused) {
        this.inputManager.exitPointerLock();
      } else {
        this.inputManager.requestPointerLock();
      }
      this.broadcastUI();
    };

    // Hotbar selection
    this.inputManager.onToolCycle = (delta) => {
      let next = (this.player.selectedHotbarIndex + delta) % 9;
      if (next < 0) next += 9;
      this.player.selectedHotbarIndex = next;
      this.handViewModel.updateHeldItem(this.player.getSelectedSlot());
      sound.playClick();
      this.broadcastUI();
    };

    this.inputManager.onHotbarSelect = (indexOrDelta, isRelative = false) => {
      if (isRelative) {
        let newIdx = (this.player.selectedHotbarIndex + indexOrDelta) % 9;
        if (newIdx < 0) newIdx += 9;
        this.player.selectedHotbarIndex = newIdx;
      } else {
        this.player.selectedHotbarIndex = Math.max(0, Math.min(8, indexOrDelta));
      }
      this.handViewModel.updateHeldItem(this.player.getSelectedSlot());
      this.broadcastUI();
    };

    // Creative flight toggle
    this.inputManager.onFlyToggle = () => {
      if (this.player.gameMode === 'creative') {
        this.player.physics.isFlying = !this.player.physics.isFlying;
        this.player.physics.velocity.set(0, 0, 0);
        this.player.physics.onGround = false;
        this.broadcastUI();
      }
    };

    // Left Click in air: tool whoosh & arm swing
    // Use all mouse motion preceding the click, even between two frames.
    input.beforeAction = () => {
      const { dx, dy } = input.consumeMouseDelta();
      if (dx || dy) this.cameraController.updateLook(dx, dy);
    };
    this.inputManager.onLeftClick = () => {
      if (
        this.isInventoryOpen ||
        this.isCraftingTableOpen ||
        this.isFurnaceOpen ||
        this.isChestOpen ||
        this.isPaused
      )
        return;
      this.handViewModel.triggerSwing();
      this.handleMining(0);
      sound.playToolSwing();
    };

    // Right Click: Block Place or Interact
    this.inputManager.onRightClick = () => {
      this.handleRightClick();
    };
  }

  closeModals(lock = true) {
    this.tablePos = null;
    this.isInventoryOpen = false;
    this.isCraftingTableOpen = false;
    this.isFurnaceOpen = false;
    this.isChestOpen = false;
    this.isBuildMenuOpen = false;
    this.furnacePos = null;
    this.chestPos = null;
    this.isPaused = false;
    if (lock) this.inputManager.requestPointerLock();
    this.broadcastUI();
  }

  handleRightClick() {
    if (this.busy) return false;
    this.useDelay = 0.22;
    const selected = this.player.getSelectedSlot();

    // Check if eating food
    if (
      selected &&
      [
        'apple',
        'bread',
        'raw_porkchop',
        'cooked_porkchop',
        'raw_beef',
        'cooked_beef',
        'melon_slice',
      ].includes(selected.id)
    ) {
      if (this.player.eatFood(selected.id)) {
        sound.playEatingCrunch();
        this.handViewModel.triggerSwing();
        this.player.useSelectedItem(1);
        this.broadcastUI();
        return true;
      }
    }

    if (selected?.id === 'bow') {
      const arrows = this.player.inventory.findIndex((s) => s?.id === 'arrow');
      if (arrows === -1 && this.player.gameMode !== 'creative') return false;
      const eye = this.player.physics.getEyePosition(),
        dir = this.cameraController.getForwardVector();
      this.arrows.fire(eye, dir);
      if (this.player.gameMode !== 'creative' && --this.player.inventory[arrows].count === 0)
        this.player.inventory[arrows] = null;
      this.player.useSelectedItem();
      sound.playToolSwing();
      this.handViewModel.triggerSwing();
      this.broadcastUI();
      return true;
    }
    // Check shearing sheep
    if (selected && selected.id === 'shears') {
      const eyePos2 = this.player.physics.getEyePosition();
      const forward2 = this.cameraController.getForwardVector();
      const hitMob = this.mobManager.hitMob(
        eyePos2,
        forward2,
        0,
        Math.min(3.8, this.raycaster.castRay(eyePos2, forward2).distance ?? 4),
      );
      if (hitMob && hitMob.type === 'sheep' && !hitMob.sheared) {
        const wool = hitMob.shear();
        if (wool)
          this.spawnItemDrop(
            wool.id,
            wool.count,
            hitMob.position.x,
            hitMob.position.y + 0.8,
            hitMob.position.z,
          );
        this.player.useSelectedItem();
        sound.playBlockBreak('grass');
        this.handViewModel.triggerSwing();
        this.broadcastUI();
        return true;
      }
    }

    // Cast ray to targeted block
    const eyePos = this.player.physics.getEyePosition();
    const forward = this.cameraController.getForwardVector();
    const hit = this.raycaster.castRay(eyePos, forward);

    if (hit.hit) {
      // 1. Right click interactive blocks
      if (hit.blockId === BLOCKS.CRAFTING_TABLE) {
        this.tablePos = hit.blockPos.clone();
        this.isCraftingTableOpen = true;
        this.inputManager.exitPointerLock();
        this.broadcastUI();
        return true;
      }
      if (hit.blockId === BLOCKS.FURNACE) {
        this.isFurnaceOpen = true;
        this.furnacePos = { x: hit.blockPos.x, y: hit.blockPos.y, z: hit.blockPos.z };
        this.inputManager.exitPointerLock();
        this.broadcastUI();
        return true;
      }
      if (hit.blockId === BLOCKS.CHEST) {
        this.isChestOpen = true;
        this.chestPos = { x: hit.blockPos.x, y: hit.blockPos.y, z: hit.blockPos.z };
        this.inputManager.exitPointerLock();
        this.broadcastUI();
        return true;
      }
      // Hoe tilling dirt -> farmland
      if (
        selected &&
        typeof selected.id === 'string' &&
        selected.id.includes('hoe') &&
        (hit.blockId === BLOCKS.GRASS || hit.blockId === BLOCKS.DIRT)
      ) {
        if (hit.blockId === BLOCKS.GRASS || hit.blockId === BLOCKS.DIRT) {
          const above = this.chunkManager.getBlock(hit.blockPos.x, hit.blockPos.y + 1, hit.blockPos.z);
          if (above === BLOCKS.AIR) {
            this.chunkManager.editBlock(hit.blockPos.x, hit.blockPos.y, hit.blockPos.z, BLOCKS.FARMLAND);
            sound.playBlockPlace('grass');
            this.player.useSelectedItem();
            this.handViewModel.triggerSwing();
            this.broadcastUI();
            return true;
          }
        }
      }
      // Plant wheat seeds on farmland
      if (
        selected &&
        (selected.id === 'wheat_seeds' || selected.id === 'wheat') &&
        hit.blockId === BLOCKS.FARMLAND
      ) {
        const above = this.chunkManager.getBlock(hit.blockPos.x, hit.blockPos.y + 1, hit.blockPos.z);
        if (above === BLOCKS.AIR) {
          this.chunkManager.editBlock(hit.blockPos.x, hit.blockPos.y + 1, hit.blockPos.z, BLOCKS.SPROUT);
          this.player.useSelectedItem(1);
          this.broadcastUI();
          return true;
        }
      }

      // 2. Place Block from hotbar
      if (selected && typeof selected.id === 'number') {
        const placePos = hit.placePos;
        const placeBlockId = selected.id;

        // Check player bounding box collision so block doesn't trap player
        const playerBox = this.player.physics.getAABB();
        const blockBox = {
          minX: placePos.x,
          maxX: placePos.x + 1,
          minY: placePos.y,
          maxY: placePos.y + 1,
          minZ: placePos.z,
          maxZ: placePos.z + 1,
        };

        const def = getBlockDef(placeBlockId);
        const overlapsPlayer = def.solid && playerBox.intersects(blockBox);

        if (!overlapsPlayer) {
          const placed = this.chunkManager.editBlock(placePos.x, placePos.y, placePos.z, placeBlockId);
          if (placed) {
            sound.playBlockPlace(def.sound || 'stone');
            this.handViewModel.triggerSwing();

            // Placed torch point light
            if (placeBlockId === BLOCKS.TORCH) {
              this.lightEngine.addTorch(placePos.x, placePos.y, placePos.z);
            }

            this.player.useSelectedItem(1);
            this.handViewModel.updateHeldItem(this.player.getSelectedSlot());
            this.broadcastUI();
            return true;
          }
        }
      }
    }
  }

  // Mining / Block Breaking System
  handleMining(dt) {
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.breakDelay = Math.max(0, (this.breakDelay || 0) - dt);
    if (
      this.breakDelay ||
      (!this.inputManager.mouseButtons.left && !this.inputManager.pad.mine) ||
      this.isInventoryOpen ||
      this.isCraftingTableOpen ||
      this.isFurnaceOpen ||
      this.isChestOpen ||
      this.isPaused
    ) {
      this.miningProgress = 0;
      this.miningTarget = null;
      this.raycaster.updateTarget(
        this.raycaster.castRay(
          this.player.physics.getEyePosition(),
          this.cameraController.getForwardVector(),
        ),
        0,
      );
      return;
    }

    const eyePos = this.player.physics.getEyePosition();
    const forward = this.cameraController.getForwardVector();

    const hit = this.raycaster.castRay(eyePos, forward);
    const weapon = this.player.getSelectedSlot()?.id;
    const damage =
      typeof weapon === 'string' && weapon.endsWith('_sword')
        ? { wooden: 5, stone: 6, iron: 8, golden: 7, diamond: 10 }[weapon.split('_')[0]] || 4
        : 2;
    const hitMob = this.mobManager.hitMob(
      eyePos,
      forward,
      this.attackCooldown <= 0 ? damage : 0,
      Math.min(3.8, hit.distance ?? 4),
    );
    if (hitMob) {
      if (this.attackCooldown <= 0) {
        this.attackCooldown = 0.42;
        if (damage > 2) this.player.useSelectedItem();
        this.handViewModel.triggerSwing();
        sound.playToolSwing();
        this.broadcastUI();
      }
      this.miningTarget = null;
      this.miningProgress = 0;
      return;
    }

    if (hit.hit) {
      const { blockPos, blockId } = hit;
      const def = getBlockDef(blockId);

      if (def.hardness < 0) {
        // Bedrock is unbreakable
        this.raycaster.updateTarget(hit, 0);
        return;
      }

      // Creative instant break
      if (this.player.gameMode === 'creative') {
        this.breakBlock(blockPos.x, blockPos.y, blockPos.z, blockId);
        this.breakDelay = 0.15;
        this.handViewModel.triggerSwing();
        return;
      }

      // Calculate break speed based on tool & hardness
      const held = this.player.getSelectedSlot();
      let toolSpeed = 1.0;
      if (held && typeof held.id === 'string') {
        if (def.tool === 'pickaxe' && held.id.includes('pickaxe'))
          toolSpeed = held.id.includes('diamond')
            ? 8.0
            : held.id.includes('iron')
              ? 6.0
              : held.id.includes('stone')
                ? 4.0
                : 2.0;
        else if (def.tool === 'axe' && held.id.endsWith('_axe'))
          toolSpeed = held.id.includes('diamond') ? 8.0 : held.id.includes('iron') ? 6.0 : 3.0;
        else if (def.tool === 'shovel' && held.id.includes('shovel'))
          toolSpeed = held.id.includes('diamond') ? 8.0 : 4.0;
      }

      if (held?.id === 'shears' && def.tool === 'shears') toolSpeed = 6;
      const targetKey = `${blockPos.x},${blockPos.y},${blockPos.z}`;
      if (this.miningTarget !== targetKey) {
        this.miningTarget = targetKey;
        this.miningProgress = 0;
        this.miningTimer = 0;
      }

      // Trigger arm swing & digging tick sound
      this.miningTimer += dt;
      if (this.miningTimer > 0.2) {
        this.handViewModel.triggerSwing();
        sound.playDigTick(def.sound || 'stone');
        this.miningTimer = 0;
      }

      const breakTime = Math.max(0.05, (def.hardness * 1.5) / toolSpeed);
      // Click-to-act remains responsive while held mining is twice as fast.
      this.miningProgress += (dt * 2) / breakTime;

      this.raycaster.updateTarget(hit, this.miningProgress);

      if (this.miningProgress >= 1.0) {
        this.breakBlock(blockPos.x, blockPos.y, blockPos.z, blockId);

        this.miningProgress = 0;
        this.miningTarget = null;
        this.raycaster.updateTarget(null, 0);
      }
    } else {
      this.miningProgress = 0;
      this.miningTarget = null;
      this.raycaster.updateTarget(null, 0);
    }
  }

  breakBlock(x, y, z, blockId) {
    const def = getBlockDef(blockId);
    if (def.hardness < 0 || !this.chunkManager.editBlock(x, y, z, BLOCKS.AIR)) return false;
    if (def.hardness > 0 && this.player.getSelectedSlot()?.durability) this.player.useSelectedItem();
    const above = this.chunkManager.getBlock(x, y + 1, z);
    if (def.solid && getBlockDef(above).isPlantOrMesh) this.breakBlock(x, y + 1, z, above);

    sound.playBlockBreak(def.sound || 'stone');
    this.particleEngine.spawnBlockBreakParticles(x, y, z, blockId);

    if (blockId === BLOCKS.TORCH) {
      this.lightEngine.removeTorch(x, y, z);
    }
    if (blockId === BLOCKS.FURNACE) {
      const f = furnaceManager.getOrCreate(x, y, z);
      // drop furnace contents
      [f.input, f.fuel, f.output].forEach((slot) => {
        if (slot) this.spawnItemDrop(slot.id, slot.count, x + 0.5, y + 0.5, z + 0.5, slot);
      });
      furnaceManager.remove(x, y, z);
    }
    if (blockId === BLOCKS.CHEST) {
      const chestInv = chestManager.getOrCreate(x, y, z);
      chestInv.forEach((slot) => {
        if (slot) this.spawnItemDrop(slot.id, slot.count, x + 0.5, y + 0.7, z + 0.5, slot);
      });
      chestManager.remove(x, y, z);
    }
    if (blockId === BLOCKS.WHEAT && this.player.gameMode === 'survival') {
      // wheat drops wheat + seeds
      this.spawnItemDrop('wheat', 1, x + 0.5, y + 0.5, z + 0.5);
      this.spawnItemDrop('wheat_seeds', 2, x + 0.5, y + 0.5, z + 0.5);
    } else if (this.player.gameMode === 'survival') {
      if (def.drops) {
        const dropId = def.drops.id;
        const count = def.drops.count || 1;
        // chance handling for leaves
        if (def.drops.chance !== undefined && Math.random() > def.drops.chance) {
          if (def.drops.alternative && Math.random() < (def.drops.alternative.chance || 0))
            this.spawnItemDrop(
              def.drops.alternative.id,
              def.drops.alternative.count,
              x + 0.5,
              y + 0.5,
              z + 0.5,
            );
        } else {
          this.spawnItemDrop(dropId, count, x + 0.5, y + 0.5, z + 0.5);
        }
      }
    }

    this.broadcastUI();
    return true;
  }

  spawnItemDrop(itemId, count, x, y, z, meta = {}) {
    const vx = (Math.random() - 0.5) * 1.35;
    const vy = 3.5;
    const vz = (Math.random() - 0.5) * 1.35;
    const drop = new ItemDrop(this.scene, this.chunkManager, itemId, count, x, y, z, vx, vy, vz);
    drop.durability = meta.durability;
    drop.maxDurability = meta.maxDurability;
    this.itemDrops.push(drop);
    return drop;
  }

  // Broadcast game state to React HUD
  broadcastUI() {
    if (!this.onUIUpdate) return;

    const biomeData = this.biomeGen.getBiomeData(
      Math.floor(this.player.physics.position.x),
      Math.floor(this.player.physics.position.z),
    );

    this.handViewModel.updateHeldItem(this.player.getSelectedSlot());
    const pack = this.player.inventory.filter(Boolean).map((s) => keyOf(s.id));
    const milestones = [
      (v) => v.endsWith('_log'),
      (v) => v.endsWith('_planks'),
      (v) => v === 'crafting_table',
      (v) => v === 'cobblestone',
      (v) => v === 'furnace',
      (v) => v === 'signal_lamp',
    ];
    if (this.player.gameMode === 'survival')
      for (let i = this.progress; i < milestones.length; i++)
        if (pack.some(milestones[i])) this.progress = i + 1;
    this.onUIUpdate({
      started: this.started,
      ready: this.ready,
      hasSave: this.hasSave,
      saveError: this.saveError,
      tools: !!this.modelContext,
      day: this.day,
      progress: this.progress,
      flying: this.player.physics.isFlying,
      hurt: this.player.hurtTimer > 0,
      cause: this.player.lastHurtCause,
      heading: this.cameraController.yaw,
      underwater: this.player.physics.headInWater,
      mining: this.miningProgress,

      health: this.player.health,
      maxHealth: this.player.maxHealth,
      hunger: this.player.hunger,
      maxHunger: this.player.maxHunger,
      oxygen: this.player.oxygen,
      maxOxygen: this.player.maxOxygen,
      inventory: [...this.player.inventory],
      selectedSlotIndex: this.player.selectedHotbarIndex,
      gameMode: this.player.gameMode,
      fps: this.fps,
      posX: this.player.physics.position.x.toFixed(2),
      posY: this.player.physics.position.y.toFixed(2),
      posZ: this.player.physics.position.z.toFixed(2),
      biome: biomeData.name,
      timeOfDay: this.skybox.timeOfDay,
      isPaused: this.isPaused,
      isInventoryOpen: this.isInventoryOpen,
      isCraftingTableOpen: this.isCraftingTableOpen,
      isFurnaceOpen: this.isFurnaceOpen,
      isChestOpen: this.isChestOpen,
      isBuildMenuOpen: this.isBuildMenuOpen,
      furnacePos: this.furnacePos,
      chestPos: this.chestPos,
      showDebug: this.showDebug,
      weather: this.weather.isRaining ? 'Rain' : this.weather.isSnowing ? 'Snow' : 'Clear',
    });
  }

  // Procedural Structure Construction with optional progressive timelapse animation
  buildStructure(type = 'cottage', options = {}) {
    let targetX, targetY, targetZ;
    const pos = options.origin || options.pos;
    if (pos && typeof pos.x === 'number' && typeof pos.z === 'number') {
      targetX = Math.round(pos.x);
      targetZ = Math.round(pos.z);
      if (typeof pos.y === 'number') {
        targetY = Math.round(pos.y);
      } else {
        const gh = this.worldGen.getHeight(targetX, targetZ);
        targetY = Math.max(gh, Math.round(this.player.physics.position.y) - 1);
      }
    } else {
      const forward = this.cameraController.getForwardVector();
      const dist = type === 'pyramid' || type === 'castle' ? 12 : 8;
      targetX = Math.round(this.player.physics.position.x + forward.x * dist);
      targetZ = Math.round(this.player.physics.position.z + forward.z * dist);
      const gh = this.worldGen.getHeight(targetX, targetZ);
      targetY = Math.max(gh, Math.round(this.player.physics.position.y) - 1);
    }

    this.cancelBuild();
    const unique = new Map();
    for (const b of StructureBuilder.getStructureBlocks(type, targetX, targetY, targetZ)) {
      if (b.y < 1 || b.y >= 128) continue;
      unique.set([b.x, b.y, b.z].join(), b);
    }
    const blocks = [];
    for (const b of unique.values()) {
      this.chunkManager.loadChunk(Math.floor(b.x / 16), Math.floor(b.z / 16));
      if (this.chunkManager.getBlock(b.x, b.y, b.z) !== b.blockId) blocks.push(b);
    }
    blocks.sort((a, b) => a.y - b.y);

    // Save undo batch
    const undoBatch = [];
    for (const b of blocks) {
      const oldId = this.chunkManager.getBlock(b.x, b.y, b.z);
      undoBatch.push({ x: b.x, y: b.y, z: b.z, oldBlockId: oldId, newBlockId: b.blockId });
    }
    if (this.webMcpUndoStack) {
      this.webMcpUndoStack.push(undoBatch);
      if (this.webMcpUndoStack.length > 20) this.webMcpUndoStack.shift();
    }

    // Scenic camera positioning only if explicitly requested (e.g. from Quick Build UI)
    if (options.adjustCamera === true) {
      const offsetDist = type === 'pyramid' || type === 'castle' ? 16 : 11;
      const viewX = targetX;
      const viewZ = targetZ + offsetDist;
      const viewGroundY = this.worldGen.getHeight(viewX, viewZ);
      const viewY = Math.max(targetY + 3.0, viewGroundY + 2.5);

      this.player.physics.position.set(viewX, viewY, viewZ);
      this.player.physics.velocity.set(0, 0, 0);
      this.player.physics.isFlying = true;

      // Aim camera directly at the building facade
      const eyeY = viewY + 1.62;
      const dx = targetX - viewX;
      const dy = targetY + 3.2 - eyeY;
      const dz = targetZ - viewZ;
      const horizDist = Math.sqrt(dx * dx + dz * dz);
      this.cameraController.yaw = Math.atan2(-dx, -dz);
      this.cameraController.pitch = Math.atan2(dy, horizDist);
      this.cameraController.euler.x = this.cameraController.pitch;
      this.cameraController.euler.y = this.cameraController.yaw;
      this.cameraController.euler.z = 0;
      this.camera.quaternion.setFromEuler(this.cameraController.euler);
    }

    if (options.instant) {
      this.chunkManager.setBlocksBatch(blocks);
      sound.playBlockPlace('wood');
      this.broadcastUI();
      return { targetX, targetY, targetZ, count: blocks.length };
    }

    // Cancel any previous build before starting another one.
    if (this.structureBuildTimer) clearInterval(this.structureBuildTimer);

    // Smooth progressive construction with SFX and particle bursts
    let index = 0;
    const batchSize = 12;
    this.structureBuildTimer = setInterval(() => {
      if (index >= blocks.length) {
        clearInterval(this.structureBuildTimer);
        this.structureBuildTimer = null;
        sound.playLevelUp?.();
        this.broadcastUI();
        return;
      }
      const batch = blocks.slice(index, index + batchSize);
      this.chunkManager.setBlocksBatch(batch);
      for (const b of batch.slice(-1)) {
        if (b.blockId !== BLOCKS.AIR) {
          this.particleEngine.spawnBlockBreakParticles(b.x, b.y, b.z, b.blockId);
        }
      }
      sound.playBlockPlace(batch[0]?.sound || 'wood');
      this.handViewModel.triggerSwing();
      index += batchSize;
    }, 25);

    return { targetX, targetY, targetZ, count: blocks.length, type };
  }

  // Main Game Loop
  loop(time) {
    if (!this.isRunning) return;

    const dt = Math.max(0, Math.min((time - this.lastTime) / 1000, 0.1));
    const elapsed = Math.max(0, Math.min(0.5, (time - this.lastTime) / 1000));
    this.lastTime = time;

    if (!this.started || this.busy) this.chunkManager.update(this.player.physics.position);
    if (!this.ready && this.chunkManager.chunks.size >= 12 && this.nearbyReady()) {
      this.ready = true;
      this.broadcastUI();
    }
    this.frame = requestAnimationFrame((t) => this.loop(t));
    if (this.busy || document.hidden) this.movement.active?.cancel();
    if (document.hidden) return;
    this.inputManager.pad.poll(dt);
    if (!this.started) {
      if (!this.ready) return;
      // Leave time for input, menus and the two streaming workers while
      // the title camera drifts. Only gameplay requests every display frame.
      if (time - (this.lastPreview ?? -Infinity) < 32) return;
      this.lastPreview = time;
      const pos = this.player.physics.position;
      for (const mob of this.mobManager.mobs) {
        if (mob.head) mob.head.rotation.y = Math.sin(time * 0.001 + mob.position.x) * 0.2;
        if (mob.tail) mob.tail.rotation.y = Math.sin(time * 0.003) * 0.24;
      }
      this.handViewModel.group.visible = false;
      this.camera.position.copy(pos);
      this.camera.position.y += this.hasSave ? 1.62 : 1.76;
      this.camera.rotation.set(
        this.hasSave ? this.cameraController.pitch : -0.061,
        this.hasSave ? this.cameraController.yaw : -0.045 + 0.028 * Math.sin(time * 0.00017),
        0,
        'YXZ',
      );
      this.skybox.update(0, pos, false, this.chunkManager.renderDistance);
      if (this.chunkManager.changed) {
        this.chunkManager.changed = false;
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.render();
      return;
    }
    this.handViewModel.group.visible = true;
    if (!this.busy) this.frameCount++;
    else {
      this.fpsTimer = time;
      this.frameCount = 0;
    }
    if (time - this.fpsTimer >= 1000) {
      this.fps = Math.max(1, Math.round((this.frameCount * 1000) / (time - this.fpsTimer)));
      this.frameCount = 0;
      this.fpsTimer = time;
      if (this.autoQuality && !this.busy) {
        const next = Math.max(
          this.software ? 0.5 : 0.65,
          Math.min(1, this.scale + (this.fps < 38 ? -0.1 : this.fps > 57 ? 0.05 : 0)),
        );
        if (next !== this.scale) {
          this.scale = next;
          this.renderer.setPixelRatio(next);
        }
      }
      sound.ambience({
        rain: this.weather.isRaining,
        water: this.player.physics.inWater || this.nearRiver(),
        quiet: this.isPaused,
      });
    }
    if (!this.isPaused && this.player.health > 0) furnaceManager.update(elapsed);
    if (time - (this.uiTime || 0) > 125) {
      this.uiTime = time;
      this.broadcastUI();
    }
    if (!this.busy) {
      // 1. Mouse look
      const { dx, dy } = this.inputManager.consumeMouseDelta();
      this.cameraController.updateLook(dx, dy);

      // 2. Player Movement & Physics
      const physics = this.player.physics;
      const wet = physics.inWater;
      const n = Math.max(1, Math.ceil(dt * 90));
      for (let i = 0; i < n; i++) {
        const move = this.movement.active;
        this.player.update(dt / n, move?.keys || this.inputManager.sampleKeys(), this.cameraController.yaw);
        move?.after(dt / n);
      }
      this.chunkManager.update(physics.position);
      if (!wet && physics.inWater) {
        this.particleEngine.spawnWaterSplash(physics.position);
        sound.playFootstep('water');
      }
      if (physics.position.y < -10) this.spawn();
      this.useDelay = (this.useDelay || 0) - dt;
      if (
        (this.inputManager.mouseButtons.right || this.inputManager.pad.use) &&
        this.useDelay <= 0 &&
        typeof this.player.getSelectedSlot()?.id === 'number'
      )
        this.handleRightClick();

      // Footstep cadence
      const speed = Math.sqrt(this.player.physics.velocity.x ** 2 + this.player.physics.velocity.z ** 2);
      if (this.player.physics.onGround && speed > 1.0) {
        this.stepTimer = (this.stepTimer || 0) + dt * (this.player.physics.isSprinting ? 15.0 : 10.0);
        if (this.stepTimer >= Math.PI) {
          this.stepTimer = 0;
          const groundBlock = this.chunkManager.getBlock(
            Math.floor(this.player.physics.position.x),
            Math.floor(this.player.physics.position.y - 0.2),
            Math.floor(this.player.physics.position.z),
          );
          const gDef = getBlockDef(groundBlock);
          sound.playFootstep(gDef.sound || 'grass');
        }
      } else {
        this.stepTimer = 0;
      }

      // 3. Camera Positioning & Head Bob
      this.cameraController.update(
        dt,
        this.player.physics,
        this.player.physics.isSprinting,
        this.player.physics.inWater,
      );

      // 4. Mining & Block interaction
      this.handleMining(dt);

      // 5. Item Drops update
      for (let i = this.itemDrops.length - 1; i >= 0; i--) {
        const drop = this.itemDrops[i];
        const removed = drop.update(dt, this.player.physics.position, this.player);
        if (removed) {
          this.itemDrops.splice(i, 1);
        }
      }

      // 6. Mobs update
      const isNight = this.skybox.night;
      this.mobManager.update(dt, this.player.physics.position, this.player, isNight);
      this.arrows.update(dt, this.player);

      // 7. Dynamic Lighting & Handheld Torch
      const selected = this.player.getSelectedSlot();
      const isHoldingTorch = selected && selected.id === BLOCKS.TORCH;
      this.lightEngine.update(this.player.physics.position, isHoldingTorch);

      // 8. Skybox & Day/Night Cycle
      const prev = this.skybox.timeOfDay;
      this.skybox.update(
        dt,
        physics.position,
        physics.headInWater,
        this.chunkManager.renderDistance,
        this.weather.isRaining || this.weather.isSnowing,
      );
      if (prev > this.skybox.timeOfDay) this.day++;
      this.chunkManager.waterMaterial.color.setHex(this.skybox.night ? 0x1b4b68 : 0x2bbac1);

      // 9. Particle Engine AAA: torch smoke, lava embers, rain splash
      // torch smoke tick every 0.35s near player torches
      this.torchSmokeTimer = (this.torchSmokeTimer || 0) + dt;
      if (this.torchSmokeTimer > 0.38) {
        this.torchSmokeTimer = 0;
        // find nearest torch within 8 blocks
        const px = Math.floor(this.player.physics.position.x),
          py = Math.floor(this.player.physics.position.y),
          pz = Math.floor(this.player.physics.position.z);
        for (let dx = -6; dx <= 6; dx++)
          for (let dy = -2; dy <= 3; dy++)
            for (let dz = -6; dz <= 6; dz++) {
              const block = this.chunkManager.getBlock(px + dx, py + dy, pz + dz);
              if (block === BLOCKS.TORCH && Math.random() < 0.22) {
                this.particleEngine.spawnTorchSmoke(px + dx, py + dy, pz + dz);
              }
              if (block === BLOCKS.LAVA && Math.random() < 0.12) {
                this.particleEngine.spawnLavaEmber(px + dx, py + dy, pz + dz);
              }
            }
        if (this.weather.isRaining && this.player.physics.onGround && !this.player.physics.headInWater) {
          const rx = px + (Math.random() - 0.5) * 10,
            rz = pz + (Math.random() - 0.5) * 10;
          const gy = this.worldGen.getHeight(rx, rz);
          if (Math.random() < 0.65) this.particleEngine.spawnRainSplash(rx, gy + 1, rz, 2);
        }
      }
      this.particleEngine.update(dt);

      // 10. Hand ViewModel with walking bobbing
      this.handViewModel.update(dt, this.player.physics.onGround && speed > 1.0, speed);

      // 13. Weather
      this.weather.update(
        dt,
        this.player.physics.position,
        this.biomeGen.getBiomeData(
          Math.floor(this.player.physics.position.x),
          Math.floor(this.player.physics.position.z),
        ).type,
      );

      // 14. Lava damage
      const feetBlock = this.chunkManager.getBlock(
        Math.floor(this.player.physics.position.x),
        Math.floor(this.player.physics.position.y + 0.3),
        Math.floor(this.player.physics.position.z),
      );
      if (feetBlock === BLOCKS.LAVA && this.player.gameMode !== 'creative') {
        this.lavaHurtTimer = (this.lavaHurtTimer || 0) + dt;
        if (this.lavaHurtTimer > 0.6) {
          this.player.takeDamage(2, 'Lava');
          this.lavaHurtTimer = 0;
        }
      } else {
        this.lavaHurtTimer = 0;
      }

      this.water.update(dt);
      this.growTimer = (this.growTimer || 0) + dt;
      if (this.growTimer > 1) {
        for (const [key, remaining] of this.crops) {
          const [x, y, z] = key.split(',').map(Number);
          if (!this.chunkManager.getChunk(Math.floor(x / 16), Math.floor(z / 16))) continue;
          const left = remaining - this.growTimer * (this.weather.isRaining ? 2 : 1);
          if (left > 0) this.crops.set(key, left);
          else
            this.chunkManager.setBlock(
              x,
              y,
              z,
              this.chunkManager.getBlock(x, y, z) === BLOCKS.SPROUT ? BLOCKS.YOUNG_WHEAT : BLOCKS.WHEAT,
            );
        }
        this.growTimer = 0;
      }
      if (this.player.health <= 0) {
        this.inputManager.exitPointerLock();
        this.broadcastUI();
      }
    }
    if (this.busy && time - (this.lastRender || 0) < 350) return;
    if (time - (this.shadowTime || 0) > 180) {
      this.shadowTime = time;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.lastRender = time;
    this.render();
  }

  render() {
    this.chunkManager.solidMaterial.updateLights?.(this.skybox, this.lightEngine);
    const map = this.renderer.shadowMap;
    const shadows = map.enabled && (map.autoUpdate || map.needsUpdate);
    const planes = this.chunkManager.prepare(this.camera, shadows);
    this.mobManager.herd.update(
      this.mobManager.mobs,
      shadows ? null : planes,
      map.enabled ? null : this.chunkManager,
    );
    this.renderer.render(this.scene, this.camera);
  }

  nearbyReady() {
    const { x, z } = this.player.physics.position;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const c = this.chunkManager.getChunk(Math.floor(x / 16) + dx, Math.floor(z / 16) + dz);
        if (!c?.solidMesh) return false;
      }
    return true;
  }

  nearRiver() {
    const p = this.player.physics.position;
    for (const [x, z] of [
      [0, -4],
      [4, 0],
      [0, 4],
      [-4, 0],
    ])
      if (
        Math.abs(p.y - 63) < 5 &&
        this.chunkManager.getBlock(Math.floor(p.x) + x, 62, Math.floor(p.z) + z) === BLOCKS.WATER
      )
        return true;
    return false;
  }

  async autoSave() {
    const ok = await save(this);
    if (this.started) this.saveError = !ok;
    return ok;
  }
  snapshot() {
    return snapshot(this);
  }
  loadSaveData(data) {
    restore(this, data);
  }

  setting(key, value) {
    if (key === 'mode') {
      this.player.gameMode = value;
      this.player.physics.isFlying = false;
    }
    if (key === 'distance') {
      this.chunkManager.renderDistance = value;
    }
    if (key === 'fov') this.cameraController.baseFov = value;
    if (key === 'sensitivity') this.cameraController.sensitivity = value / 10000;
    if (key === 'bob') this.cameraController.enableBobbing = value;
    if (key === 'auto') {
      this.autoQuality = value;
      if (!value) this.renderer.setPixelRatio((this.scale = 1));
    }
    if (key === 'shadows') {
      this.renderer.shadowMap.enabled = value;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.broadcastUI();
  }

  handleResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  dispose() {
    this.movement.active?.cancel();
    this.isRunning = false;
    this.events.abort();
    clearInterval(this.interval);
    this.cancelBuild();
    cancelAnimationFrame(this.frame);
    this.inputManager.dispose();
    this.chunkManager.dispose();
    this.mobManager.clear();
    this.mobManager.herd.dispose();
    this.handViewModel.dispose();
    this.arrows.dispose();
    this.modelContext?.dispose?.();
    this.scene.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.dispose?.();
    });
    this.renderer.dispose();
    this.container.innerHTML = '';
  }
}
