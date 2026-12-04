import { createXorshift32, fnv1a32Hex, rleDecodeInto, rleEncodeInto } from './binaryFoundation';
import type { LanguageCode, PhysicsMode, RenderMode } from './types';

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
  error?: string;
}

export const MAX_BYTECODE_SOURCE_CHARS = 16_384;
export const MAX_BYTECODE_INSTRUCTIONS = 4_096;
export const MAX_VM_STEPS = 4_096;
export const MAX_VM_LOGS = 64;

/**
 * Compiles Mungil Engine DSL lines into bounded 16-bit packed instructions.
 * Operands are unsigned 10-bit values; malformed values are rejected, not wrapped.
 */
export function compileBytecode(source: string): CompiledBytecode {
  const errors: string[] = [];
  const packed: number[] = [];
  if (source.length > MAX_BYTECODE_SOURCE_CHARS) {
    return {
      instructions: Int16Array.of((OPCODES.END << 10) | 0),
      linesCompiled: 1,
      errors: [`Source exceeds ${MAX_BYTECODE_SOURCE_CHARS} characters.`],
    };
  }

  const lines = source.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const clean = lines[idx].replace(/#.*$/, '').trim();
    if (!clean) continue;
    if (packed.length >= MAX_BYTECODE_INSTRUCTIONS) {
      errors.push(`Instruction count exceeds ${MAX_BYTECODE_INSTRUCTIONS}.`);
      break;
    }
    const tokens = clean.split(/\s+/);
    const opName = tokens[0]?.toUpperCase() ?? '';
    const op = OPCODES[opName];
    if (op === undefined) {
      errors.push(`Line ${idx + 1}: unknown opcode "${tokens[0]}".`);
      continue;
    }
    if (tokens.length > 2) {
      errors.push(`Line ${idx + 1}: expected one opcode and at most one operand.`);
      continue;
    }
    const arg = Number(tokens[1] ?? '0');
    if (!Number.isInteger(arg) || arg < 0 || arg > 0x3ff) {
      errors.push(`Line ${idx + 1}: operand must be an integer from 0 to 1023.`);
      continue;
    }
    packed.push(((op & 0x3f) << 10) | arg);
  }

  if (packed.length === 0) packed.push((OPCODES.END << 10) | 0);
  for (let i = 0; i < packed.length; i++) {
    const op = (packed[i] >>> 10) & 0x3f;
    const arg = packed[i] & 0x3ff;
    if ((op === OPCODES.JMP || op === OPCODES.JZ) && arg >= packed.length) {
      errors.push(`Instruction ${i}: jump target ${arg} is outside the ${packed.length}-instruction program.`);
    }
  }

  return { instructions: Int16Array.from(packed), linesCompiled: packed.length, errors };
}

/**
 * Deterministic VM with fixed registers, bounded program size, step budget and log budget.
 * Invalid jumps/opcodes halt safely; no target is silently clamped to another instruction.
 */
export function runBytecodeVm(instructions: Int16Array, maxSteps = 256): VmRunResult {
  const regs = new Int32Array(16);
  const logs: string[] = [];
  let pc = 0;
  let cmpFlag = 0;
  let steps = 0;
  let halted = false;
  let error: string | undefined;
  const stepLimit = Number.isFinite(maxSteps)
    ? Math.max(0, Math.min(MAX_VM_STEPS, Math.floor(maxSteps)))
    : 256;
  const pushLog = (message: string): void => {
    if (logs.length < MAX_VM_LOGS) logs.push(message);
  };

  if (instructions.length === 0) {
    return { steps: 0, registers: [0, 0, 0, 0], logs, halted: true, error: 'Program is empty.' };
  }
  if (instructions.length > MAX_BYTECODE_INSTRUCTIONS) {
    return { steps: 0, registers: [0, 0, 0, 0], logs, halted: true, error: 'Program exceeds the instruction limit.' };
  }

  while (pc >= 0 && pc < instructions.length && steps < stepLimit) {
    const word = instructions[pc] & 0xffff;
    const op = (word >>> 10) & 0x3f;
    const arg = word & 0x3ff;
    steps += 1;
    pc += 1;

    switch (op) {
      case OPCODES.SAY:
        pushLog(`SAY#${arg}: Dialog frame triggered`);
        break;
      case OPCODES.CHOICE:
        pushLog(`CHOICE#${arg}: Branch A/B active`);
        break;
      case OPCODES.SET:
        regs[0] = arg;
        pushLog(`SET r0=${arg}`);
        break;
      case OPCODES.ADD:
        regs[0] += arg;
        pushLog(`ADD r0+=${arg} -> ${regs[0]}`);
        break;
      case OPCODES.CMP:
        cmpFlag = regs[0] === arg ? 0 : regs[0] < arg ? -1 : 1;
        break;
      case OPCODES.JMP:
        if (arg >= instructions.length) {
          error = `Invalid JMP target ${arg}.`;
          halted = true;
          pc = instructions.length;
        } else {
          pc = arg;
        }
        break;
      case OPCODES.JZ:
        if (cmpFlag === 0) {
          if (arg >= instructions.length) {
            error = `Invalid JZ target ${arg}.`;
            halted = true;
            pc = instructions.length;
          } else {
            pc = arg;
          }
        }
        break;
      case OPCODES.SPAWN:
        regs[1] += 1;
        pushLog(`SPAWN entityType=${arg} (count=${regs[1]})`);
        break;
      case OPCODES.PLAY:
        pushLog(`PLAY track=${arg}`);
        break;
      case OPCODES.WAIT:
        pushLog(`WAIT ${arg} ticks`);
        break;
      case OPCODES.END:
        halted = true;
        pc = instructions.length;
        break;
      default:
        error = `Unknown opcode ${op} at instruction ${pc - 1}.`;
        halted = true;
        pc = instructions.length;
        break;
    }
    if (halted) break;
  }

  if (!halted && steps >= stepLimit) error = error ?? `Step limit ${stepLimit} reached.`;
  return {
    steps,
    registers: Array.from(regs.slice(0, 4)),
    logs,
    halted,
    ...(error ? { error } : {}),
  };
}

export const OPCODE_NAMES: Record<number, string> = Object.fromEntries(
  Object.entries(OPCODES).map(([name, code]) => [code, name])
);

export interface DisassembledLine {
  pc: number;
  word: number;
  hex: string;
  binary: string;
  mnemonic: string;
  operand: number;
  text: string;
}

/**
 * Disassembles 16-bit packed Mungil VM words into readable assembly lines with bit-field inspection.
 */
export function disassembleBytecode(instructions: Int16Array): DisassembledLine[] {
  const out: DisassembledLine[] = [];
  for (let pc = 0; pc < instructions.length; pc++) {
    const word = instructions[pc] & 0xffff;
    const op = (word >>> 10) & 0x3f;
    const arg = word & 0x3ff;
    const mnemonic = OPCODE_NAMES[op] ?? `OP_${op}`;
    const hex = `0x${word.toString(16).toUpperCase().padStart(4, '0')}`;
    const binary = `${op.toString(2).padStart(6, '0')}_${arg.toString(2).padStart(10, '0')}`;
    const text = mnemonic === 'END' ? 'END' : `${mnemonic} ${arg}`;
    out.push({ pc, word, hex, binary, mnemonic, operand: arg, text });
  }
  return out;
}

export interface AssembledProgram extends CompiledBytecode {
  labels: Record<string, number>;
  disassembly: DisassembledLine[];
}

/**
 * Two-pass label-aware Mungil Assembly compiler (supports `#` or `;` comments and `label:` targets).
 * Emits standard 16-bit instructions compatible with `runBytecodeVm`.
 */
export function assembleMungilAsm(source: string): AssembledProgram {
  if (source.length > MAX_BYTECODE_SOURCE_CHARS) {
    const instructions = Int16Array.of((OPCODES.END << 10) | 0);
    return {
      instructions,
      linesCompiled: 1,
      errors: [`Source exceeds ${MAX_BYTECODE_SOURCE_CHARS} characters.`],
      labels: {},
      disassembly: disassembleBytecode(instructions),
    };
  }

  const labels: Record<string, number> = {};
  const errors: string[] = [];
  const pending: Array<{ lineNo: number; opName: string; rawArg?: string }> = [];

  const lines = source.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    let clean = lines[idx].replace(/[#;].*$/, '').trim();
    if (!clean) continue;

    while (true) {
      const labelMatch = clean.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
      if (!labelMatch) break;
      const labelName = labelMatch[1];
      if (labelName in labels) {
        errors.push(`Line ${idx + 1}: duplicate label "${labelName}".`);
      } else {
        labels[labelName] = pending.length;
      }
      clean = labelMatch[2].trim();
      if (!clean) break;
    }

    if (!clean) continue;
    if (pending.length >= MAX_BYTECODE_INSTRUCTIONS) {
      errors.push(`Instruction count exceeds ${MAX_BYTECODE_INSTRUCTIONS}.`);
      break;
    }
    const tokens = clean.split(/\s+/);
    if (tokens.length > 2) {
      errors.push(`Line ${idx + 1}: expected one opcode and at most one operand.`);
      continue;
    }
    pending.push({ lineNo: idx + 1, opName: tokens[0].toUpperCase(), rawArg: tokens[1] });
  }

  const packed: number[] = [];
  for (const stmt of pending) {
    const op = OPCODES[stmt.opName];
    if (op === undefined) {
      errors.push(`Line ${stmt.lineNo}: unknown opcode "${stmt.opName}".`);
      continue;
    }
    let arg = 0;
    if (stmt.rawArg !== undefined) {
      if (stmt.rawArg in labels && (op === OPCODES.JMP || op === OPCODES.JZ)) {
        arg = labels[stmt.rawArg];
      } else {
        arg = Number(stmt.rawArg);
      }
    }
    if (!Number.isInteger(arg) || arg < 0 || arg > 0x3ff) {
      errors.push(`Line ${stmt.lineNo}: operand "${stmt.rawArg}" must be 0..1023 or a valid label.`);
      continue;
    }
    packed.push(((op & 0x3f) << 10) | arg);
  }

  if (packed.length === 0) packed.push((OPCODES.END << 10) | 0);
  for (let i = 0; i < packed.length; i++) {
    const op = (packed[i] >>> 10) & 0x3f;
    const arg = packed[i] & 0x3ff;
    if ((op === OPCODES.JMP || op === OPCODES.JZ) && arg >= packed.length) {
      errors.push(`Instruction ${i}: jump target ${arg} is outside the ${packed.length}-instruction program.`);
    }
  }

  const instructions = Int16Array.from(packed);
  return {
    instructions,
    linesCompiled: instructions.length,
    errors,
    labels,
    disassembly: disassembleBytecode(instructions),
  };
}

/**
 * Formats a compact uppercase hex + ASCII dump (bounded) for binary asset inspection.
 */
export function formatHexDump(bytes: Uint8Array, maxBytes = 128, bytesPerRow = 16): string {
  const limit = Math.min(bytes.length, Math.max(0, maxBytes));
  const lines: string[] = [];
  for (let offset = 0; offset < limit; offset += bytesPerRow) {
    const addr = offset.toString(16).toUpperCase().padStart(4, '0');
    const hexParts: string[] = [];
    let ascii = '';
    for (let i = 0; i < bytesPerRow; i++) {
      if (offset + i < limit) {
        const b = bytes[offset + i];
        hexParts.push(b.toString(16).toUpperCase().padStart(2, '0'));
        ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
      } else {
        hexParts.push('  ');
        ascii += ' ';
      }
    }
    lines.push(`${addr}  ${hexParts.join(' ')}  |${ascii}|`);
  }
  return lines.join('\n');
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
