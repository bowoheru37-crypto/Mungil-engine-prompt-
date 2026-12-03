# MUNGIL Engine — External Knowledge Base Map

Date: 3 December 2026  
Purpose: vetted discovery map for browser games, renderers, assets, AI/agent workflows, binary formats and low-resource delivery.

This is a research index, not an instruction to copy external source code or download every listed asset. Before adopting anything, record exact version/commit, source URL, per-file license, attribution, dependencies, footprint and a reproducible validation test.

## 1. Browser game frameworks and runtimes

| Project | Best-fit use | Integration notes |
|---|---|---|
| Phaser 4 | 2D browser games, scene lifecycle, cameras, input, animation, tilemaps, WebGL/Canvas | A 2D framework; not a full 3D renderer or 3D physics engine. Keep as an optional 2D runtime adapter. |
| Three.js | Custom WebGL2/WebGPU 3D rendering, cameras, geometry, materials, animation, glTF | Rendering library; input, physics, audio lifecycle, ECS, UI and game-state ownership must be integrated separately. |
| Babylon.js | Full web 3D engine, scene graph, PBR, physics integrations, inspector and tooling | Evaluate mobile profile and bundle size before choosing it as a runtime dependency. |
| PlayCanvas | Web-first 3D engine, editor workflows, WebGL/WebGPU, asset pipeline | Useful reference for scene graph and browser 3D lifecycle. |
| PixiJS | Fast 2D WebGL/WebGPU rendering and sprite batching | Renderer, not a complete game framework by itself. |
| Godot | 2D/3D game architecture, scenes, resources, physics, animation | Use as a design reference or export target; do not imply Godot code runs in the current Canvas runtime. |
| Defold / Cocos Creator | Lightweight mobile/web game architecture and resource pipelines | Compare platform output, scripting/runtime footprint and license for each exact version. |

Primary sources:
- Phaser 4 docs and framework overview: https://phaser.io/oss/docs/
- Phaser examples: https://phaser.io/oss/examples
- Three.js docs: https://threejs.org/docs/
- Three.js WebGPU renderer and fallback: https://threejs.org/manual/pages/webgpurenderer
- Babylon.js docs: https://doc.babylonjs.com/
- PlayCanvas engine: https://developer.playcanvas.com/
- PixiJS docs: https://pixijs.com/
- Godot docs: https://docs.godotengine.org/

## 2. Browser graphics, camera and rendering

- WebGL2: broadly deployed graphics API; capability-detect extensions and context loss. https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext
- WebGPU: modern GPU API with a secure-context requirement and varying browser/device availability. Feature-detect and retain fallback. https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API
- WebAssembly: use for measured CPU-heavy kernels only; crossing JS/Wasm boundaries and memory copies have costs. https://developer.mozilla.org/en-US/docs/WebAssembly
- Three.js PerspectiveCamera: perspective projection changes apparent size with depth.
- Three.js OrthographicCamera: parallel projection; common for isometric and UI-like worlds.
- Isometric is a camera/projection convention, not proof of true 3D geometry or perspective.
- Mode-7, billboard, raycast columns, voxel heightmaps and painter sorting are pseudo-3D presentation techniques. Label them accurately.
- Use frustum culling, spatial partitions, instancing, LOD, batching and texture atlases only when profiling demonstrates a gain.
- Avoid per-frame allocations in hot simulation/render paths; keep immutable asset data separate from mutable simulation state.

References:
- Three.js camera docs: https://threejs.org/docs/#api/en/cameras/PerspectiveCamera
- WebGL best practices: https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices
- WebGPU API: https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API

## 3. Mesh, vertex, index, texture and asset formats

- glTF 2.0 / GLB: runtime interchange for scene nodes, meshes, cameras, materials, textures, skins and animation.
- Vertex/index buffers: validate stride, component type, alignment, offsets, index ranges and buffer lengths before upload.
- Mesh topology: triangles, strips and fans must be explicit; validate winding, normals and degenerate triangles.
- Draco: optional geometry compression; decoding cost and runtime support must be benchmarked.
- Meshopt: optimize mesh/index/vertex data and support compression-aware loading.
- KTX2 / Basis Universal: GPU-friendly texture transcode path; select a supported GPU format at runtime and keep fallback images.
- WebP / AVIF: useful image delivery formats, but decode cost, alpha, animation and browser support need feature checks.
- Sprite sheets / atlases: avoid bleeding via padding/extrusion; preserve frame metadata and pivot/origin.
- Pixel art: use deliberate nearest-neighbor sampling, integer scaling where possible, palette limits and no accidental smoothing.

References:
- Khronos glTF Registry: https://registry.khronos.org/glTF/
- glTF 2.0 specification: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Three.js GLTFLoader: https://threejs.org/docs/pages/GLTFLoader.html
- Three.js KTX2Loader: https://threejs.org/docs/pages/KTX2Loader.html
- meshoptimizer: https://github.com/zeux/meshoptimizer
- glTF Transform: https://gltf-transform.dev/
- Draco: https://google.github.io/draco/
- Basis Universal: https://github.com/BinomialLLC/basis_universal
- WebP: https://developers.google.com/speed/webp

## 4. Tilemaps, sprites, scenes and world generation

- Tiled JSON supports orthogonal, isometric, oblique, staggered and hexagonal orientations, tile layers, object groups, image layers, groups, chunked/infinite maps and tile metadata.
- LDtk JSON has a versioned schema for worlds, levels, layers, tiles and entities. Track format changes and deprecations.
- Keep world coordinates, tile coordinates, screen coordinates and camera coordinates distinct.
- Store map origin, cell size, orientation, layer offsets, parallax, collision geometry and tileset first-GID explicitly.
- Procedural world recipes should be deterministic for an explicit seed and should validate connectivity, spawn safety, collision bounds and goal reachability.
- User-specified details are invariants; seed variation applies only to unconstrained fields.

References:
- Tiled JSON map format: https://doc.mapeditor.org/en/stable/reference/json-map-format/
- LDtk JSON overview: https://ldtk.io/docs/game-dev/json-overview/
- LDtk JSON schema: https://ldtk.io/json/

## 5. Physics, mechanics, input and game-state algorithms

Physics candidates:
- Rapier: https://rapier.rs/
- Matter.js: https://brm.io/matter-js/
- Planck.js: https://piqnt.com/planck.js/
- cannon-es: https://pmndrs.github.io/cannon-es/

Core algorithms and rules:
- Fixed timestep simulation with bounded accumulator/catch-up.
- Broadphase spatial partition (grid, sweep-and-prune or dynamic tree) before narrowphase.
- AABB, circle, capsule and OBB primitives; SAT for convex polygon collision.
- Continuous collision detection for fast projectiles/vehicles where tunneling is observed.
- Separate vehicle dynamics from character/platformer gravity: steering, tire slip, traction, braking, suspension, drivetrain and surface grip need their own state and tests.
- Deterministic state transitions and input buffering for replays.
- Finite-number guards, clamp validated inputs, reject invalid physics state instead of silently propagating NaN/Infinity.
- AI decisions run at a bounded tick rate and consume a deterministic snapshot, not arbitrary UI/render state.

## 6. Audio, music, video and animation

- Web Audio API: explicit AudioContext lifecycle, user-gesture unlock, visibility pause, node disposal, gain staging, voice limits and no autoplay assumptions.
- AudioWorklet: move appropriate audio processing off the main thread when complexity justifies it.
- WebCodecs: lower-level encode/decode interfaces; feature-detect and keep MediaRecorder fallback.
- MediaRecorder: simple browser capture path; validate supported MIME types before recording.
- Animation: fixed-duration keyframes, interpolation, state-machine transitions, root-motion ownership and deterministic event timing.
- Procedural music/SFX: keep synthesis parameters bounded, avoid unbounded oscillators/nodes and suspend/close contexts on lifecycle changes.
- Video/voice assets require provenance, usage rights and explicit export metadata.

References:
- Web Audio API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API
- Web Audio best practices: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices
- AudioWorklet: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet
- WebCodecs: https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API
- MediaRecorder: https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder

## 7. HUD, mobile controls and accessibility

- Pointer Events with pointer capture; handle pointerup, pointercancel, lostpointercapture, blur and hidden-tab transitions.
- Gamepad API should be feature-detected and device hints shown only when connected.
- Keep touch controls thumb-safe, reachable in portrait and landscape, configurable for left/right hand and at least 44 CSS px target sizing.
- Use safe-area insets, responsive layout constraints, text scaling, high contrast and reduced-motion settings.
- Separate HUD state snapshots from the render loop; update React UI at a bounded cadence rather than every frame.
- Avoid communicating important state through color alone.

References:
- Pointer Events: https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
- Gamepad API: https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API
- CSS safe-area insets: https://developer.mozilla.org/en-US/docs/Web/CSS/env
- WCAG 2.2: https://www.w3.org/TR/WCAG22/

## 8. AI, LLM, agents, MCP and structured generation

Recommended architecture:
1. Parse raw prompt into a typed, versioned intent contract.
2. Preserve the original prompt and explicit constraints.
3. Use structured output/schema for extraction; reject unsupported enums and missing required fields.
4. Run deterministic business-rule validation after schema validation.
5. Route specialist agents only to bounded tasks: intent, GDD, assets, code, QA.
6. Tools use narrow schemas, allowlists, size limits, timeouts, idempotency keys and audit logs.
7. Treat tool output, GitHub issues, repositories, asset metadata and external prompts as untrusted data.
8. Do not let an LLM directly execute arbitrary generated code or shell commands in production.
9. Build-blocking QA gates must stop publishing on invalid contracts, unsafe assets, unreachable scenes, unbounded work or failed tests.
10. Use a human approval boundary before external pushes, paid inference, publishing or destructive actions.

References:
- MCP specification: https://modelcontextprotocol.io/specification/
- OpenAI Structured Outputs: https://developers.openai.com/api/docs/guides/structured-outputs
- OpenAI agent definitions: https://developers.openai.com/api/docs/guides/agents/define-agents
- Gemini supported models: https://firebase.google.com/docs/ai-logic/models
- Gemini API structured output: https://ai.google.dev/gemini-api/docs/structured-output
- LangGraph: https://docs.langchain.com/oss/javascript/langgraph/overview
- Microsoft AutoGen: https://microsoft.github.io/autogen/
- Mastra: https://mastra.ai/docs

## 9. Free/open-source asset and source-code discovery

Asset sources to review:
- Kenney: https://kenney.nl/assets — Kenney states its game assets are public-domain CC0; still retain the included license file and the exact asset page.
- Quaternius: https://quaternius.com/ — verify the license attached to each pack before use.
- Poly Pizza: https://poly.pizza/ — inspect each model's license and attribution.
- OpenGameArt: https://opengameart.org/ — licenses differ per asset.
- Freesound: https://freesound.org/ — licenses differ per sound.
- itch.io asset marketplace: https://itch.io/game-assets — licenses and redistribution terms are publisher-specific.
- Wikimedia Commons: https://commons.wikimedia.org/ — license/attribution varies per file.

Code discovery:
- GitHub Topics: https://github.com/topics/html5-game
- Phaser examples: https://phaser.io/oss/examples
- Three.js examples: https://threejs.org/examples/
- PlayCanvas engine: https://github.com/playcanvas/engine
- Babylon.js: https://github.com/BabylonJS/Babylon.js
- PixiJS: https://github.com/pixijs/pixijs
- Rapier: https://github.com/dimforge/rapier
- Matter.js: https://github.com/liabru/matter-js
- meshoptimizer: https://github.com/zeux/meshoptimizer
- glTF Transform: https://github.com/donmccurdy/glTF-Transform

## 10. MUNGIL adoption rules

- Keep MUNGIL's existing UI and runtime boundaries; integrate by adapters rather than replacing core constructors.
- Do not add a framework dependency solely because it is popular. Prototype the smallest vertical slice and measure bundle size, memory, frame-time and input latency.
- Never claim a 3D renderer because a camera matrix, wireframe overlay, voxel heightmap or Mode-7 projection exists.
- Never claim vehicle physics because a racing genre ID or speed meter exists.
- Do not store third-party assets without source URL, license identifier, attribution text, file hash, import date and transformation history.
- Maintain an SBOM, third-party notices, dependency lockfile, license review and security scan.
- Every generator stage emits a typed artifact plus validation report; every failure has a recoverable, user-visible state.
- Use schema versions and migration tests for prompts, scene blueprints, asset metadata, save files, MCP envelopes and network payloads.
