import { createXorshift32, fnv1a32Hex, rleDecodeInto, rleEncodeInto } from './binaryFoundation.ts';
import type { LanguageCode, PhysicsMode, RenderMode } from './types.ts';

export const OPCODES: Record<string, number> = {
  SAY: 1,
  CHOICE: 2,
  SET: 3,
  ADD: 4,
  CMP: 5,
  JMP: 6,
  JZ: 7,
  SPAWN: 8,
  PLAY: 9,
  WAIT: 10,
  END: 63,
};

export interface CompiledBytecode {
  instructions: Int16Array;
  linesCompiled: number;
  errors: string[];
}

export interface VmRunResult {
  steps: number;
  registers: number[];
  logs: string[];
  halted: boolean;
}

export const BYTECODE_MAX_INSTRUCTIONS = 4096;
export const BYTECODE_REGISTER_COUNT = 16;

/**
 * Compiles Mungil Engine DSL lines into 16-bit packed instructions:
 * bits 15..10 = 6-bit opcode, bits 9..0 = unsigned 10-bit operand (0..1023).
 */
export function compileBytecode(source: string): CompiledBytecode {
  const lines = source.split(/\r?\n/);
  const parsed: Array<{ op: number; opName: string; arg: number; lineNo: number }> = [];
  const errors: string[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const clean = lines[idx].replace(/#.*$/, '').trim();
    if (!clean) continue;
    if (parsed.length >= BYTECODE_MAX_INSTRUCTIONS) {
      errors.push(`Line ${idx + 1}: instruction cap (${BYTECODE_MAX_INSTRUCTIONS}) exceeded`);
      break;
    }
    const tokens = clean.split(/\s+/);
    const opName = tokens[0]?.toUpperCase() ?? '';
    const op = OPCODES[opName];
    if (op === undefined) {
      errors.push(`Line ${idx + 1}: unknown opcode "${tokens[0]}"`);
      continue;
    }
    const rawArg = tokens[1] ?? '0';
    const arg = Number.parseInt(rawArg, 10);
    if (tokens[1] !== undefined && !Number.isFinite(arg)) {
      errors.push(`Line ${idx + 1}: invalid integer operand "${tokens[1]}"`);
      continue;
    }
    const safeArg = Math.max(0, Math.min(0x3ff, Number.isFinite(arg) ? arg : 0));
    parsed.push({ op, opName, arg: safeArg, lineNo: idx + 1 });
  }

  const packed: number[] = [];
  const count = parsed.length;
  for (const item of parsed) {
    if ((item.op === OPCODES.JMP || item.op === OPCODES.JZ) && item.arg >= count) {
      errors.push(`Line ${item.lineNo}: ${item.opName} target ${item.arg} out of bounds (0..${Math.max(0, count - 1)})`);
    }
    packed.push(((item.op & 0x3f) << 10) | (item.arg & 0x3ff));
  }

  if (packed.length === 0) {
    packed.push((OPCODES.END << 10) | 0);
  }

  return {
    instructions: Int16Array.from(packed),
    linesCompiled: packed.length,
    errors,
  };
}

/**
 * Deterministic 16-bit bytecode VM with fixed Int32Array registers & max-step guard.
 */
export function runBytecodeVm(instructions: Int16Array, maxSteps = 256): VmRunResult {
  const regs = new Int32Array(BYTECODE_REGISTER_COUNT);
  const logs: string[] = [];
  const stepCap = Math.max(1, Math.min(4096, Math.floor(maxSteps)));
  const len = Math.min(instructions.length, BYTECODE_MAX_INSTRUCTIONS);
  let pc = 0;
  let cmpFlag = 0;
  let steps = 0;
  let halted = false;

  while (pc >= 0 && pc < len && steps < stepCap) {
    const word = instructions[pc] & 0xffff;
    const op = (word >>> 10) & 0x3f;
    const arg = word & 0x3ff;
    steps += 1;
    pc += 1;

    switch (op) {
      case OPCODES.SAY:
        logs.push(`SAY#${arg}: Dialog frame triggered`);
        break;
      case OPCODES.CHOICE:
        logs.push(`CHOICE#${arg}: Branch A/B active`);
        break;
      case OPCODES.SET:
        regs[0] = arg;
        logs.push(`SET r0=${arg}`);
        break;
      case OPCODES.ADD:
        regs[0] = (regs[0] + arg) | 0;
        logs.push(`ADD r0+=${arg} -> ${regs[0]}`);
        break;
      case OPCODES.CMP:
        cmpFlag = regs[0] === arg ? 0 : regs[0] < arg ? -1 : 1;
        break;
      case OPCODES.JMP:
        if (arg >= len) {
          logs.push(`HALT: JMP target ${arg} out of bounds`);
          halted = true;
          pc = len;
        } else {
          pc = arg;
        }
        break;
      case OPCODES.JZ:
        if (cmpFlag === 0) {
          if (arg >= len) {
            logs.push(`HALT: JZ target ${arg} out of bounds`);
            halted = true;
            pc = len;
          } else {
            pc = arg;
          }
        }
        break;
      case OPCODES.SPAWN:
        regs[1] = (regs[1] + 1) | 0;
        logs.push(`SPAWN entityType=${arg} (count=${regs[1]})`);
        break;
      case OPCODES.PLAY:
        logs.push(`PLAY track=${arg}`);
        break;
      case OPCODES.WAIT:
        logs.push(`WAIT ${arg} ticks`);
        break;
      case OPCODES.END:
      default:
        halted = true;
        pc = len;
        break;
    }
  }

  return {
    steps,
    registers: Array.from(regs.slice(0, 4)),
    logs,
    halted,
  };
}

/**
 * Deterministic xorshift32 PRNG for reproducible worlds, loot, and maps.
 */
export function createSeedRng(seed: number): () => number {
  return createXorshift32(seed, { defaultSeed: 123456789 });
}

export interface ProceduralSeedWorld {
  seed: number;
  guardianName: string;
  loot: string;
  rarity: number;
  width: number;
  height: number;
  grid: string[];
}

export function generateSeedWorld(seed: number): ProceduralSeedWorld {
  const rng = createSeedRng(seed);
  const names = ['Bowo', 'Nara', 'Kala', 'Sari', 'Raka', 'Luna'];
  const loots = ['Light Potion', 'Sun Key', 'Aether Blade', 'Light Shard'];
  const guardianName = `${names[Math.floor(rng() * names.length)]}-${Math.floor(rng() * 900 + 100)}`;
  const loot = loots[Math.floor(rng() * loots.length)];
  const rarity = Math.floor(rng() * 100);
  const width = Math.floor(rng() * 6 + 8);
  const height = Math.floor(rng() * 4 + 6);
  const grid: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) {
        row += '#';
      } else {
        row += rng() > 0.74 ? '#' : '.';
      }
    }
    grid.push(row);
  }
  return { seed, guardianName, loot, rarity, width, height, grid };
}

/**
 * Real Run-Length Encoding (.pak) binary packer + unpacker with MPAK7 header & canonical FNV-1a checksum.
 */
export function computeChecksum(input: string): string {
  return fnv1a32Hex(input);
}

const MPAK7_MAGIC = [77, 80, 65, 75, 55] as const;

export function packRleBytes(jsonText: string): {
  bytes: Uint8Array;
  rawSize: number;
  packedSize: number;
  ratioPct: number;
  checksum: string;
} {
  const raw = new TextEncoder().encode(jsonText);
  const scratch = new Uint8Array(MPAK7_MAGIC.length + raw.length * 2);
  scratch.set(MPAK7_MAGIC, 0);
  const payloadLen = rleEncodeInto(raw, raw.length, scratch, MPAK7_MAGIC.length);
  const bytes = payloadLen >= 0 ? scratch.slice(0, MPAK7_MAGIC.length + payloadLen) : Uint8Array.from(MPAK7_MAGIC);
  const ratioPct = raw.length > 0 ? Math.max(0, Math.round((1 - bytes.length / raw.length) * 100)) : 0;
  return {
    bytes,
    rawSize: raw.length,
    packedSize: bytes.length,
    ratioPct,
    checksum: computeChecksum(jsonText),
  };
}

export function unpackRleBytes(bytes: Uint8Array): string {
  if (
    bytes.length < MPAK7_MAGIC.length ||
    bytes[0] !== MPAK7_MAGIC[0] ||
    bytes[1] !== MPAK7_MAGIC[1] ||
    bytes[2] !== MPAK7_MAGIC[2] ||
    bytes[3] !== MPAK7_MAGIC[3] ||
    bytes[4] !== MPAK7_MAGIC[4]
  ) {
    throw new Error('Invalid MPAK7 header');
  }
  let decodedLen = 0;
  for (let i = MPAK7_MAGIC.length; i + 1 < bytes.length; i += 2) {
    const run = bytes[i];
    if (run === 0) throw new Error('Invalid MPAK7 zero-run');
    decodedLen += run;
  }
  const out = new Uint8Array(decodedLen);
  const actual = rleDecodeInto(bytes, MPAK7_MAGIC.length, bytes.length - MPAK7_MAGIC.length, out, 0, decodedLen);
  if (actual < 0) throw new Error('Corrupt MPAK7 RLE stream');
  return new TextDecoder().decode(out.subarray(0, actual));
}

/**
 * KAPLAY-inspired 1-line Engine API (`E.*`) preserving backward compatibility with Mungil Engine V7 constructors.
 */
export interface EngineApiCallbacks {
  onCreateEntity: (id: string, x: number, y: number) => void;
  onSprite: (id: string, sprite: string) => void;
  onMove: (id: string, dx: number, dy: number) => void;
  onSound: (name: string) => void;
  onSave: (slot: 1 | 2 | 3) => void;
  onLoad: (slot: 1 | 2 | 3) => void;
  onLang: (lang: LanguageCode) => void;
  onTheme: (theme: 'dark' | 'light') => void;
  onMode: (mode: RenderMode) => void;
  onPhysics: (physics: PhysicsMode) => void;
  onShake: (intensity: number, duration: number) => void;
}

export class MungilEngineApi {
  private readonly handlers = new Map<string, Array<(payload?: unknown) => void>>();
  private readonly callbacks: Partial<EngineApiCallbacks>;

  constructor(callbacks: Partial<EngineApiCallbacks> = {}) {
    this.callbacks = callbacks;
  }

  create(id: string, x: number, y: number): void {
    this.callbacks.onCreateEntity?.(id, x, y);
  }

  sprite(id: string, name: string): void {
    this.callbacks.onSprite?.(id, name);
  }

  move(id: string, dx: number, dy: number): void {
    this.callbacks.onMove?.(id, dx, dy);
  }

  on(event: string, fn: (payload?: unknown) => void): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(fn);
    this.handlers.set(event, list);
    return () => {
      const next = (this.handlers.get(event) ?? []).filter((f) => f !== fn);
      this.handlers.set(event, next);
    };
  }

  emit(event: string, payload?: unknown): void {
    const list = this.handlers.get(event);
    if (!list) return;
    for (const fn of list) {
      fn(payload);
    }
  }

  playSound(name: string): void {
    this.callbacks.onSound?.(name);
  }

  save(slot: 1 | 2 | 3): void {
    this.callbacks.onSave?.(slot);
  }

  load(slot: 1 | 2 | 3): void {
    this.callbacks.onLoad?.(slot);
  }

  setLang(lang: LanguageCode): void {
    this.callbacks.onLang?.(lang);
  }

  setTheme(theme: 'dark' | 'light'): void {
    this.callbacks.onTheme?.(theme);
  }

  setMode(mode: RenderMode): void {
    this.callbacks.onMode?.(mode);
  }

  setPhysics(physics: PhysicsMode): void {
    this.callbacks.onPhysics?.(physics);
  }

  cameraShake(intensity: number, duration = 0.25): void {
    this.callbacks.onShake?.(intensity, duration);
  }
}
