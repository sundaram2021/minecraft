# Wildlight · Beacon Valley

A first-person voxel survival and building game for desktop browsers. Cross the river, explore the caverns, gather copper and light the tower. You can share control of the same world with a WebMCP client.

This is the next version of my [WebMCP hackathon](https://webmcp.devpost.com) project. The title camera looks into the game world. Terrain, creatures, held tools and projectiles use Three.js geometry. Code generates the block textures, item icons and environmental sounds locally.

## Run locally

Use Node 22.12+ or 24, pnpm and a WebGL 2 browser with a mouse and keyboard. Hardware acceleration is recommended.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Vite. Choose **Survival** or **Creative**, then press **Play World** or Enter. The arrow keys switch modes. Click the game to capture the mouse. If capture is unavailable, drag with the left button to aim.

## Light the tower

On a fresh Survival save, slots **1–6** hold an axe, pickaxe, sword, shovel, hoe and bow. Slots **7–9** hold torches, apples and seeds. The bow uses the 12 arrows in your pack. Older Survival saves get missing tool types in available slots on the first upgrade. Existing items stay in place.

1. Turn left at camp. Hold the left button on an oak trunk, then walk up to collect the logs. Gather at least three.
2. Press **E**, craft planks, a crafting table and sticks. Pick a stack and click a hotbar slot to move it. Right-click the destination to move one.
3. Equip the table, right-click the ground to place it, then right-click the table. Use your starter pickaxe to mine stone for eight cobblestone and craft a furnace.
4. Dig for coal and copper, and collect sand at the river. Right-click the furnace. Click fuel and materials in your pack, then collect the output. Smelt two copper ingots and two pieces of glass.
5. At a table, combine those with one coal and a torch to make a signal lamp. Place it inside the flagged tower near **20, 74, −38**.

You can keep exploring after lighting the beacon. Water spreads down and across solid ground, and drains when cut off from its source. Swim to the surface for air. Crops grow faster in rain. At night, use light, shelter and cover against hostile creatures. Respawning returns you to camp with your pack.

## Controls

| Action | Input |
| --- | --- |
| Walk, sprint, sneak | WASD, hold V or double-tap W, hold Shift |
| Look, jump or swim up | Mouse, Space |
| Mine or attack | Hold left click |
| Place, interact, eat, shear, shoot | Right click with the relevant item |
| Select, pick a block, drop one | 1–9 or wheel, middle click, Q |
| Open pack and recipes | E |
| Quick build, undo a build | B, R |
| Toggle flight in Creative | F or double Space, then Space or Shift for altitude |
| Pause, settings, save | Esc |
| Performance and coordinates | F3 |

### Standard gamepad

Press a button with the game tab focused. Use **Start** to play or pause. The left stick moves, the right stick aims, and a gentle tilt lets you walk slowly. Click the left stick to sprint or the right stick to toggle flight in Creative.

| Action | Xbox-style button |
| --- | --- |
| Jump or swim up, sneak or descend | A, B |
| Mine or attack, place or use | RT, LT |
| Previous or next hotbar slot | LB, RB or D-pad left and right |
| Pack, quick build | X, Y |
| Navigate menus, select, go back | D-pad, A, B |

The browser must expose a standard mapping. Text entry and file dialogs still use the keyboard or mouse.

Creative mode includes a searchable catalog and unlimited placement. Quick build provides six free blueprints in either mode. They replace terrain, so check the site first. The undo history covers the last 20 building commands in the current session.

## Saves

One local autosave per browser origin runs every 30 seconds during play and when the page is hidden. Use **Esc → Save world** before closing the tab. **Esc → Settings → Export** saves a JSON backup. Import replaces the current session, so export first if you want both.

The fixed seed regenerates terrain. The save stores edits, position, inventory, vitals, day, weather, objectives, crops, water updates, drops, chests and furnaces. Creatures repopulate during play. Active projectiles and undo history are temporary. There is no multiplayer server or cloud sync.

## WebMCP

When available, browser ModelContext receives the tools. The local bridge is also available through `window.webmcp` and `window.minecraftWebMCP`. Wait for the `webmcp:ready` event or the ready badge. The bridge accepts same-origin JSON-RPC `tools/list` and `tools/call` messages.

Try this in the game tab's console after loading.

```js
const { getTools, callTool } = window.webmcp
console.table((await getTools()).map(({name, description}) => ({name, description})))
await callTool('session_control', { action: 'start' })
await callTool('get_journey')
await callTool('look_at', { targetPos: { x: -4.5, y: 68.5, z: -1.5 } })
await callTool('get_target_block')
await callTool('move_player', { direction: 'forward', distance: 2 })
await callTool('list_recipes', { filter: 'planks' })
```

The 30 tools cover session control, movement, inventory, crafting, stations, combat, weather, inspection and construction. Slot indices start at zero. Walking uses the player's collision checks. Crafting consumes ingredients and larger recipes require a nearby table. Use `station_action` to transfer items. Check `success` and `message` on failed calls.

World-editing tools such as `teleport`, `give_item`, `place_block`, `set_blocks_batch` and `clear_area` have editor privileges even in Survival. Only use clients you trust. Export a backup before large edits.

## Performance and verification

Terrain generation and meshing run in separate workers. Edits can rebuild a nearby mesh while the next chunk loads. Only the four neighboring border strips travel with a chunk. The camera rejects hidden faces in four-block cells and the sun keeps the full mesh for shadow updates. Opaque ground renders before cutout leaves, and compatible animal rigs share one draw call. The hotbar caches recently held models. The tool mesher preserves every visible pixel, merges same-color faces and skips hidden faces inside an item. Animal skins share a texture atlas.

Direct edits get priority. The mesh worker accepts up to four pending chunks for a large build and skips redundant work on empty borders. A new edit can invalidate an older worker result, so the renderer avoids uploading stale geometry while keeping continuous construction visible.

The game starts at full canvas resolution with a view distance of five chunks. Hardware renderers use sun shadows by default. Software WebGL uses vertex lighting. Auto resolution is optional and does not change the view distance. Press **F3** during play to see the measured rate, renderer, draw calls and resolution.

```sh
pnpm lint
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm preview
```

With the preview running on port 4173, use another terminal.

```sh
pnpm test:browser
pnpm test:stress
pnpm test:traverse
pnpm test:heavy
pnpm test:controls
```

Run `pnpm test:native` to repeat the tool suite through Chromium’s native ModelContext with experimental web features enabled. This check fails if the browser lacks native support.

Override `URL` or `CHROMIUM_PATH` for a different server or Chromium executable. Each suite starts with fresh storage. The browser checks include an unaided harvest and crafting run and a separate fixture-based test of the 30 tools and saved world. The stress run edits and undoes 12 batches of 4,096 blocks, builds and undoes six structures, turns the camera in rain with creatures, then travels between distant areas. It reports frame times, draw calls, triangle counts and chunk recovery. Frame rate depends on the renderer, resolution and device.

The traversal test fixes the drawing buffer at 1280 × 720 and distance at five chunks. After the initial load, it holds W across two 34-block stretches in flight. On the second stretch it places eight-block bridge rows through WebMCP as it flies. The output includes FPS, p95 frame interval, draw calls, submitted triangles and edit times. A smooth 60 FPS requires a frame about every 16.7 ms. Run `HEADED=1 pnpm test:traverse` with GPU-accelerated Chromium on the target device for a hardware measurement. Check the reported renderer before interpreting results.

### Load and input checks

- **Heavy load** starts with 28 creatures and rain. Each of 64 rounds places 4,096 blocks across four chunks, waits for rebuilt meshes and a render, checks every voxel, then repeats the checks after undo. The report includes frame intervals, edit time, time to rebuilt terrain, peak geometry count and retained edits. Set `ROUNDS` to extend it.
- **Controls** uses browser keyboard, wheel, mouse buttons and drag aiming while WebMCP repeatedly edits 512 blocks nearby. It times trusted input events through the first matching draw and waits for a WebGL fence. These measurements include browser queueing and fence polling. They exclude physical device and display latency. The survival test separately requires pointer capture.
- **Gamepad** runs in the controls suite. Simulated standard controller snapshots drive the production browser input loop, menus, physics, tools and camera. The test checks the first frame, button holds, analog drift, trigger actions and disconnects. It cannot measure a physical controller.

Use the optional thresholds below to make a performance miss fail a run. Check that the output reports hardware rendering before interpreting these as GPU measurements. A 60 Hz display can report slightly more than 16.7 ms even with vertical sync.

```sh
HEADED=1 MIN_FPS=60 MAX_P95_MS=17 pnpm test:traverse
HEADED=1 MIN_FPS=60 MAX_P95_MS=17 pnpm test:heavy
HEADED=1 INPUT_ROUNDS=10 MAX_INPUT_P95_MS=50 pnpm test:controls
```

[MIT license](LICENSE)
