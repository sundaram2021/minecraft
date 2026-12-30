# Testing Wildlight

[Back to the game](../README.md) · [Browser test runner](../tests/run.cjs)

## Start a production preview

After [installing the project](../README.md#run-locally), run these commands in the repository root.

```sh
pnpm lint
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm preview
```

Keep the preview running. In a second terminal, choose a suite below. Playwright starts each suite with fresh browser storage and connects to `http://localhost:4173`. Set `URL` for a different preview or `CHROMIUM_PATH` for a specific Chromium executable.

## Choose a workload

| Command | What it checks |
| --- | --- |
| `pnpm test:browser` | Harvest and craft through normal player input. A separate fixture exercises all 30 WebMCP tools and checks the saved world after reload. |
| `pnpm test:native` | Run the tool suite through Chromium's native ModelContext with experimental web features enabled. This fails if the browser lacks native support. |
| `pnpm test:controls` | Use the keyboard, mouse, scroll wheel and drag aiming during repeated 512-block edits. A second suite feeds simulated standard gamepad inputs through the game's input loop and checks holds, drift, triggers, menus and disconnects. |
| `pnpm test:traverse` | Fly two 34-block stretches at 1280 × 720 with a five-chunk view distance. On the second pass, WebMCP adds eight blocks per row to build a 272-block bridge in flight. |
| `pnpm test:stress` | Edit and undo 12 batches of 4,096 blocks, build and undo six structures, turn the camera in rain and travel between distant areas. Check how quickly chunks recover. |
| `pnpm test:heavy` | Start in rain with 28 creatures. Each of 64 rounds places 4,096 blocks across four chunks, waits for a rebuilt frame, checks every block, then undoes the edit and checks again. Set `ROUNDS` to change the run length. |

## Measure frame time and input delay

Press **F3** during play to check the renderer, FPS, resolution and draw calls. Run headed Chromium on the target device for GPU measurements. Check the reported renderer before comparing runs. SwiftShader uses the CPU.

The game starts at full canvas resolution with a five-chunk view distance. Hardware renderers use sun shadows by default. Software WebGL uses vertex lighting. Optional automatic resolution scaling keeps the view distance unchanged.

The following examples set pass thresholds in a POSIX shell. The defaults leave these limits unset.

```sh
HEADED=1 MIN_FPS=60 MAX_P95_MS=17 pnpm test:traverse
HEADED=1 MIN_FPS=60 MAX_P95_MS=17 pnpm test:heavy
HEADED=1 INPUT_ROUNDS=10 MAX_INPUT_P95_MS=50 pnpm test:controls
```

- **Frame intervals** show uneven pacing that an average can hide. At 60 FPS, each frame has about 16.7 ms. A 17 ms p95 means 95% of measured intervals took at most 17 ms.
- **Input timing** starts at a browser input event, follows the first matching draw and waits for a WebGL fence. It includes browser queueing and fence polling. Physical controller and display latency are outside this measurement.
- **World updates** report edit and rebuild times separately. Use the heavy suite to check peak geometry counts and retained edits after undo.

## Where to investigate slow frames

- [Chunk scheduling](../src/game/world/ChunkManager.js) prioritizes nearby edits while separate workers generate and mesh terrain. Only neighboring border strips travel with each chunk. The mesh worker accepts up to four pending chunks during large builds.
- [Visibility](../src/game/world/Visibility.js) limits camera submissions in four-block cells while retaining the full mesh for shadow updates. Opaque ground renders before cutout leaves.
- [Held items](../src/game/core/HandViewModel.js) cache recently selected models. The item mesher merges adjacent faces of the same color and skips hidden faces. Compatible animal rigs share a draw call and skins share a texture atlas.
