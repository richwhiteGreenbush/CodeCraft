# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

CodeCraft (package name `3dworlds`) is a browser-based voxel world (Minecraft-style) built with Three.js and Vite, with no framework and no backend. Blocks can be placed/broken in a chunked terrain, and one special block type ("Programmable") spawns an entity that the player can visually program with a Scratch-like drag-and-drop block editor; that program then drives the entity's motion/appearance in real time.

## Commands

- `npm run dev` — start the Vite dev server
- `npm run build` — production build via Vite
- `npm run preview` — preview the production build
- There is no test suite, linter, or type checker configured in this repo.

## Architecture

### Rendering / game loop (`main.js`)
Sets up the Three.js renderer/scene/camera/lighting, wires together `World`, `EntityManager`, and `PlayerController`, and drives everything from a single `requestAnimationFrame` loop that calls `player.update(dt)` then `entityManager.update(dt)` before rendering.

### Voxel world (`config.js`, `Chunk.js`, `World.js`, `meshBuilder.js`, `blocks.js`)
- The world is a fixed `WORLD_CHUNKS x WORLD_CHUNKS` grid of `Chunk`s (`config.js`), each chunk holding a flat `Uint8Array` of block IDs (`Chunk.js`). Terrain is generated once at startup (`World.generate`) using deterministic simplex noise (seeded `mulberry32` PRNG) — there is no chunk streaming/unloading.
- `blocks.js` is the block type registry (`BLOCK` IDs, per-face material mapping, which blocks are placeable). Block IDs are stored as small ints since they live in a `Uint8Array`.
- `meshBuilder.js` performs greedy-ish face culling: for every solid voxel it only emits faces adjacent to air/glass, merging all chunk faces into one `BufferGeometry` per chunk (grouped by material index) rather than per-block meshes. `World.setBlock` triggers a remesh of the edited chunk and any neighbor chunk whose border faces may have changed visibility.
- Opaque and glass geometry are built and rendered separately (glass needs its own transparent material/mesh).

### Player (`PlayerController.js`, `voxelRaycast.js`)
- Uses Three's `PointerLockControls` for mouse look; movement/gravity/jumping and AABB-vs-voxel-grid collision are hand-rolled (`isBoxColliding`).
- Block targeting uses an Amanatides & Woo voxel-grid raycast (`voxelRaycast.js`) to find the first solid block along the camera ray, which also yields the hit face normal (for placement) and the pre-hit cell (`place`).
- Each frame, `PlayerController._updateTarget()` also raycasts against `EntityManager` (entity bodies and their floating "run icon" sprites) and picks whichever of voxel/entity/run-icon hit is closest — so entities and their run icons take priority over terrain when nearer.
- Left click breaks the targeted voxel; right click either places the selected block, opens the script editor for a targeted entity, or triggers a targeted run icon — see `_placeTargetBlock`.

### Programmable entities & scripting (`entities.js`, `scriptBlocks.js`, `scriptInterpreter.js`, `scratchEditor.js`)
This is the most involved subsystem and spans four files that must stay in sync:
- `scriptBlocks.js` defines the shared vocabulary (`BLOCK_DEFS`) of script instructions (motion/control/looks categories, their params) used by both the editor UI and the interpreter — the single source of truth for what a script node "is".
- `entities.js` (`ProgrammableEntity`, `EntityManager`) owns entity meshes, hit-testing (AABB raycast for the body, sphere raycast for the run icon), collision against the player, and lifecycle (spawn/clone/remove). Placing a `BLOCK.PROGRAMMABLE` block does not write into chunk voxel data — it spawns an entity instead, so entity occupancy is checked separately via `isCellOccupied`/`collidesBox`.
- `scriptInterpreter.js` (`tickEntity`, `runScript`) is a small stack-based interpreter: `entity.execStack` holds frames for the root script plus any nested `repeat`/`forever` bodies. It runs synchronously within a frame budget (`MAX_INSTRUCTIONS_PER_TICK`) and only yields on a `wait` or after completing one pass of a loop body, mirroring Scratch-style "everything but wait is instant" semantics. Scripts never restart themselves — only an explicit `runScript` (via clicking the run icon) sets `entity.running = true`.
- `scratchEditor.js` is the drag-and-drop modal editor (built from `BLOCK_DEFS`) for authoring an entity's `script` array; it's opened via `main.js`'s `onOpenEditor` callback when the player right-clicks an entity body.
- Entities can self-duplicate via a `duplicate` script node. To prevent runaway growth (a `forever { duplicate }` script would double the population every frame), duplication is deferred to a queue processed once per `EntityManager.update` and capped at `MAX_ENTITIES`; clones start idle rather than running, so a copied "duplicate" instruction doesn't cascade.

### UI (`ui.js`, `style.css`, `index.html`)
Plain DOM manipulation, no framework. `index.html` has static containers (`#hotbar`, `#hud`, `#overlay`, `#scratch-modal`) that `ui.js` and `scratchEditor.js` populate. `ui.js` handles the hotbar (block selection, keys 1–6) and the pointer-lock overlay; `scratchEditor.js` handles the script editor modal.

### Textures (`textures.js`)
All block textures are procedurally generated onto `<canvas>` at startup using value-noise/fbm (no external image assets), then converted to Three.js materials/textures in `createBlockMaterials`.
