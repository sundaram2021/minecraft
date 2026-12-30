<p align="center">
  <a href="https://minecraft-sooty-phi.vercel.app/">
    <img src="docs/wildlight.svg" width="390" alt="Wildlight · Beacon Valley">
  </a>
</p>

<p align="center">
  <strong>Cross the river, mine copper and light the signal tower.</strong><br>
  A first-person voxel game you can play in your browser or control through WebMCP.
</p>

<p align="center">
  <a href="https://minecraft-sooty-phi.vercel.app/"><strong>▶ Play Wildlight</strong></a>
  · <a href="#controls">Controls</a>
  · <a href="#webmcp">WebMCP</a>
  · <a href="#run-locally">Setup</a>
</p>

<p align="center">
  <a href="https://minecraft-sooty-phi.vercel.app/">
    <img src="docs/beacon-valley.gif" width="720" alt="A wooden bridge takes shape across the river, then the player walks between its lamps and looks up at the tower.">
  </a><br>
  <sub>Recorded in Creative mode · 199 blocks in one WebMCP batch · <a href="#build-the-bridge">Build this bridge</a></sub>
</p>

## Into the valley

[Open the game](https://minecraft-sooty-phi.vercel.app/) in a desktop browser with WebGL 2. Use the left and right arrow keys to choose a mode, then press **Enter**. Click the world to capture the mouse, or drag to look around.

| Survival | Creative |
| --- | --- |
| Start at camp with tools, a bow and supplies. Explore caves, grow food and find shelter before nightfall. Respawning brings you back to camp with your pack. | Fly above the valley, search the block catalog and build with unlimited supplies. Try redirecting the river or building a path to the tower. |

Press **B** for six free blueprints in either mode. They replace terrain. Press **R** to undo a build, up to 20 commands in the current session.

<details>
<summary><strong>Survival guide · How to light the tower</strong></summary>

1. Turn left at camp. Hold the left mouse button on an oak trunk and walk over the drops. Collect at least three logs.
2. Open your pack with **E**. Craft planks, a table and sticks. Move the table to your hotbar, select it and right-click the ground to place it.
3. Mine stone with your pickaxe. Take **8 cobblestone** to the table, right-click it and craft a furnace.
4. Mine copper and coal, then collect sand by the river. Place the furnace and right-click it. Add fuel and smelt **2 copper ingots** and **2 glass**. Save one coal for the lamp.
5. At the table, craft a **signal lamp** from the ingots, glass, one coal and one torch. Place it inside the flagged tower near **(20, 74, −38)**. Use **F3** to check your coordinates.

The valley stays open after you light the beacon.

</details>

## Controls

| Action | Mouse and keyboard | Standard gamepad |
| --- | --- | --- |
| Move / look | WASD / mouse | Left / right stick |
| Sprint | Hold V or double-tap W | Press and hold the left stick |
| Jump, swim up or ascend | Space | A |
| Sneak or descend | Shift | B |
| Mine or attack | Hold left click | RT |
| Place, use, eat or shoot | Right click | LT |
| Change hotbar slot | 1–9 or scroll | LB / RB or D-pad left / right |
| Open pack / quick build | E / B | X / Y |
| Toggle Creative flight | F or double-tap Space | Click right stick |
| Pause or resume | Esc | Start |

**More shortcuts** &nbsp; Middle-click to pick a block, **Q** to drop one item, **R** to undo a build and **F3** to see coordinates, FPS and renderer details.

**Gamepad** &nbsp; Focus the tab and press a button to connect. The table uses Xbox labels. Navigate menus with the D-pad, select with **A** and go back with **B**. Text and file dialogs still use the keyboard or mouse.

### Saving your world

Wildlight keeps one local save per browser and site. It saves every 30 seconds during play and when you hide the tab. Use **Esc → Save world** to save immediately.

Choose **Esc → Settings → Export** to back up your world as JSON or move it to another browser. Import replaces the current world. The game regenerates the terrain from a fixed seed and restores your edits, inventory and progress. Creatures repopulate and undo history resets between sessions.

## WebMCP

The game exposes **30 tools** that share your world, player and inventory. A client can inspect your surroundings, walk, craft at a nearby table or build alongside you. Hotbar slots start at `0`.

Wait for **WebMCP ready** on the title screen. Open the browser console in the game tab to list the tools and read the current objective, weather and nearby creatures.

```js
const tools = await window.webmcp.getTools()
console.table(tools.map(({ name, description }) => ({ name, description })))
console.log(await window.webmcp.callTool('get_journey', {}))
```

### Build the bridge

The bridge in the GIF has a walkway three blocks wide, spruce supports and ten signal lamps. The script positions you above the river, then sends all 199 blocks in one animated batch.

> [!IMPORTANT]
> Use a fresh world or export your save first. This example switches to Creative, changes your position and time of day, and replaces blocks near camp. Only connect trusted clients. Tools such as `set_blocks_batch`, `clear_area` and `give_item` also work in Survival.

<details>
<summary><strong>Show the bridge script</strong></summary>

Run this in the same console once the game is ready.

```js
{
  const { callTool } = window.webmcp
  await callTool('session_control', { action: 'start', mode: 'creative' })
  await callTool('set_flying', { flying: true })
  await callTool('teleport', { x: -5.5, y: 68.4, z: -7 })
  await callTool('look_at', { yaw: -43, pitch: -10 })
  await callTool('select_hotbar_slot', { slotIndex: 8 })
  await callTool('set_time_of_day', { time: '0.082' })

  const blocks = []
  for (let z = -10; z >= -26; z--) {
    for (let x = 1; x <= 5; x++) {
      const put = (y, block) => blocks.push({ x, y, z, block })
      const edge = x === 1 || x === 5
      const post = edge && (z + 10) % 4 === 0

      if (post) {
        for (let y = 58; y <= 63; y++) put(y, 'spruce_log')
      }
      put(64, edge ? 'spruce_planks' : 'oak_planks')
      if (edge) put(65, post ? 'spruce_log' : 'oak_fence')
      if (post) {
        put(66, 'oak_fence')
        put(67, 'signal_lamp')
      }
    }
  }
  console.log(await callTool('set_blocks_batch', { blocks, animated: true, delayMs: 20 }))
}
```

To remove the bridge, press **R** in the game before your next build or call `await window.webmcp.callTool('undo_last_build', {})`. Undo restores blocks only.

</details>

For integrations, listen for `webmcp:ready`. Browsers that support `ModelContext` receive the tools directly. The [local bridge](src/game/webmcp/WebMCPPolyfill.js) also exposes `window.webmcp` and `window.minecraftWebMCP` and supports same-origin JSON-RPC `tools/list` and `tools/call`.

## Run locally

Use Node.js 22.12+ or 24, pnpm and a desktop browser with hardware acceleration enabled.

```sh
git clone https://github.com/sundaram2021/minecraft.git
cd minecraft
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. The single-player game runs in the browser without a backend or API key.

### Inside the game

| Area | Where to start |
| --- | --- |
| World | [Valley](src/game/world/Valley.js) and [water flow](src/game/world/WaterFlow.js) shape the landscape. [ChunkManager](src/game/world/ChunkManager.js) coordinates terrain generation and mesh updates in workers. |
| Rendering | [VoxelMesher](src/game/world/VoxelMesher.js) builds the geometry. [TextureAtlas](src/game/world/TextureAtlas.js) generates block textures locally. Three.js renders the world behind both the title screen and gameplay. |
| Player | [Game](src/game/core/Game.js) runs the simulation. [GamepadInput](src/game/core/GamepadInput.js) routes controller actions through the same handlers as the mouse and keyboard. |
| WebMCP | [Play tools](src/game/webmcp/PlayTools.js) handle the session, inventory and crafting. [World tools](src/game/webmcp/MinecraftWebMCPTools.js) handle movement, inspection and building. |

Run `pnpm lint`, `pnpm test` and `pnpm build` for the local checks. The [browser testing guide](docs/testing.md) covers real gameplay, WebMCP, controller response, chunk traversal and heavy builds.

---

Built for the [WebMCP hackathon](https://webmcp.devpost.com) · [MIT license](LICENSE)
