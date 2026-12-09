# 01 · Binary Code Foundation, Bytecode VM & Metadata Security

`src/engine/binaryFoundation.ts` and `src/engine/bytecode.ts` provide the deterministic low-level data foundation of Mungil Engine V7 so assets, saves, archives, and metadata payloads remain compact, bounds-safe, and allocation-free on low-RAM Android hardware.

---

## 1. Endianness, Hashing & Unified PRNG

All binary containers use **Little-Endian (LE)** byte ordering and canonical 32-bit math inside `src/engine/binaryFoundation.ts`:

- **Integer & IEEE-754 Float I/O:** `readU16LE`, `writeU16LE`, `readU32LE`, `writeU32LE`, `readI32LE`, `writeI32LE`, `readF32LE`, `writeF32LE`. Float serialization reuses a single module-scoped 4-byte `DataView` (`F32_SCRATCH_VIEW`) so floating-point serialization causes zero heap allocations.
- **Canonical Checksums:**
  - `fnv1a32(input)` / `fnv1a32Hex(input)` / `fnv1aBytes(bytes, off, len)`: Single authoritative FNV-1a 32-bit hash shared across save-slot validation (`storage.ts`), `MPAK7` payloads (`bytecode.ts`), prompt intent seeding, and asset generation (`proceduralPipeline.ts`).
  - `crc32Bytes(bytes, off, len)` / `crc32Hex(input)`: Standard IEEE 802.3 (`0xEDB88320`) CRC-32 computed via a pre-allocated 256-entry `Uint32Array` lookup table.
- **Deterministic PRNG:** `createXorshift32(seed, opts)` powers `createSeedRng` (`bytecode.ts`) and `createSeededRng` (`proceduralPipeline.ts`) for reproducible terrains, waves, and loot.

---

## 2. Binary Codecs & Containers

### A. Zero-Alloc RLE Codec & `MPAK7` Stream
- `rleEncode(src, length)` and `rleEncodeInto(src, length, dst, dOff)` emit `[run (1..255), byte]` pairs directly into caller-owned `Uint8Array` buffers.
- `rleDecodeInto(src, off, len, dst, dOff, dMax)` decodes in-place with strict bounds checks and returns `-1` on zero-runs, odd lengths, or buffer overflow.
- `packRleBytes` / `unpackRleBytes` (`bytecode.ts`) wrap RLE streams with a 5-byte `MPAK7` magic header (`77 80 65 75 55`) and exact pre-computed output buffer length.

### B. `PAK1` Sorted TOC Binary Archive
- **Header (16 bytes):** `Magic "PAK1"` (4B) + `Version = 1` (`u16`) + `Count` (`u16`, capped at `8192`) + `DataStart` (`u32`) + `TotalSize` (`u32`).
- **TOC Entry (12 bytes each):** Sorted `id` (`i32`) + `offset` (`u32`) + `length` (`u32`).
- **`BinaryPakArchive`:** Validates header, unsigned offsets/bounds, and strictly ascending TOC IDs on construction; provides `O(log n)` binary search via `.indexOf(id)`, `.sliceEntry(id)`, `.crc32Of(id)`, and `.decodeUtf8Entry(id)`.

### C. `BinaryIndexedImage`
- Stores compact `1..1024 x 1..1024` indexed sprites with `1..64` RGBA palette colors (`4B` per entry) and optional RLE payload compression.
- `decode()` rejects out-of-range dimensions, overflowing pixel counts, and palette indices `>= palCount`.

---

## 3. Bytecode VMs (`bytecode.ts` & Typed Mungil `mbin2Compiler.ts`)

- **Compact Script VM (`src/engine/bytecode.ts`):** 16-bit words (`bits 15..10 = opcode`, `bits 9..0 = operand`) executed inside `Int32Array(16)` registers with a `256`-step guard.
- **Typed Mungil Compiler & MBIN2 v2 Pipeline (`src/engine/mbin2Compiler.ts`):**
  - Canonical compilation flow: `.mg -> parseTypedMungil -> validateMungilSemantics -> lowerAstToTypedIr -> optimizeTypedIr -> lowerTypedIrToMbin2 -> verifyMbin2Binary -> executeMbin2Vm`.
  - **IR Optimizer (`optimizeTypedIr`):** Basic-block `LOADI + LOADI + op` constant folding, redundant self-`MOV`/`NOP` removal, and dead-temp `MOV` fusion with safe branch-target (`JMP`/`JZ`) remapping, reporting exact `TypedIrOptimizationReport` counts.
  - **Verifier & Disassembler (`verifyMbin2Binary`, `disassembleMbin2ToAsm`):** Checks 28-byte `'MBIN'` v2 headers, FNV-1a payload integrity, capability bitmasks (`audio`, `spawn`, `hud`, `camera`, `quest`, `particle`), instruction/register bounds, and rejects unconditional `JMP` self-loops (`imm === pc`).
  - **Sandboxed Register VM (`executeMbin2Vm`):** Fixed `Int32Array(16)` registers, bounded `maxGas` budget (`256` default / `4096` max), and capability-checked `Mbin2HostApi` callbacks.

---

## 4. Security Quarantine & Shareable Asset Metadata (`mungil.asset.metadata.v1`)

### Quarantine Validator (`validateProjectQuarantine` / `autoRepairProjectQuarantine`)
- Enforces `<= 512 KB` payload size and configurable nesting depth (`maxDepth = 5` default for `GameSpecV2`, `maxDepth = 8` for rich asset specs).
- Blocks prototype-pollution keys (`__proto__`, `prototype`, `constructor`), non-finite numbers, path traversal (`safeAssetPath`), and XSS/injection vectors (`<script`, `<svg`, `<iframe`, `javascript:`, `vbscript:`, `data:text/html`, `eval(`, `new Function(`, inline `on*=`).

### Shareable Asset Metadata JSON (`EditorParamsDrawer.tsx` -> Library)
Developers can export individual assets (`buildAssetMetadataPayload`) or full/filtered library bundles (`buildLibraryMetadataBundle`) as portable JSON files verified by `parseAndVerifyAssetMetadata`:

```json
{
  "schema": "mungil.asset.metadata.v1",
  "engine": "Mungil Engine V7",
  "exportedAt": "2026-11-30T08:00:00.000Z",
  "crc32": "a1b2c3d4",
  "fnv1a": "e5f60718",
  "asset": {
    "id": "gen_hero_4242",
    "mediaKind": "image",
    "subKind": "character",
    "title": "Bowo (spiky)",
    "seed": 4242,
    "traits": { "...": "..." },
    "payload": { "...": "..." }
  }
}
```
