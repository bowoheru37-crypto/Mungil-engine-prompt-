/**
 * Typed Mungil Compiler & MBIN2 v2 Sandboxed Register VM
 * Pipeline:
 *   Typed Mungil Source -> Lexer -> Bounded AST -> Semantic Validator ->
 *   Deterministic Typed IR -> MBIN2 v2 Lowering -> Strict Bytecode Verifier ->
 *   Sandboxed 16-Register VM + Capability-Mediated Host API.
 */

import { crc32Bytes, readI32LE, readU16LE, readU32LE, writeI32LE, writeU16LE, writeU32LE } from './binaryFoundation.ts';
import type { GeneratedGameBlueprintSpec } from './types.ts';

export const MBIN2_MAGIC = [0x4d, 0x42, 0x49, 0x4e] as const; // 'MBIN'
export const MBIN2_VERSION = 2;
export const MBIN2_HEADER_BYTES = 28;
export const MBIN2_MAX_BYTES = 8192;
export const MBIN2_MAX_SOURCE_CHARS = 8192;
export const MBIN2_MAX_TOKENS = 1024;
export const MBIN2_MAX_AST_NODES = 256;
export const MBIN2_MAX_AST_DEPTH = 8;
export const MBIN2_MAX_IR_INSTR = 512;
export const MBIN2_REGISTER_COUNT = 16;
export const MBIN2_DEFAULT_GAS = 256;
export const MBIN2_MAX_GAS = 4096;

export type MungilType = 'int' | 'fixed' | 'bool' | 'str_id';

export type MungilCapabilityName = 'audio' | 'spawn' | 'hud' | 'camera' | 'quest' | 'particle';

export const CAPABILITY_BITS: Record<MungilCapabilityName, number> = {
  audio: 1 << 0,
  spawn: 1 << 1,
  hud: 1 << 2,
  camera: 1 << 3,
  quest: 1 << 4,
  particle: 1 << 5,
};

export const ALL_CAPABILITIES_MASK =
  CAPABILITY_BITS.audio |
  CAPABILITY_BITS.spawn |
  CAPABILITY_BITS.hud |
  CAPABILITY_BITS.camera |
  CAPABILITY_BITS.quest |
  CAPABILITY_BITS.particle;

export const MBIN2_OPCODES = {
  NOP: 0,
  LOADK: 1, // r[rd] = consts[imm14]
  LOADI: 2, // r[rd] = signExtend14(imm14)
  MOV: 3, // r[rd] = r[ra]
  ADD: 4, // r[rd] = (r[ra] + r[rb]) | 0
  SUB: 5, // r[rd] = (r[ra] - r[rb]) | 0
  MUL: 6, // r[rd] = Math.imul(r[ra], r[rb])
  DIV: 7, // r[rd] = r[rb] !== 0 ? (r[ra] / r[rb]) | 0 : trap
  CMPEQ: 8, // r[rd] = r[ra] === r[rb] ? 1 : 0
  CMPNE: 9, // r[rd] = r[ra] !== r[rb] ? 1 : 0
  CMPLT: 10, // r[rd] = r[ra] < r[rb] ? 1 : 0
  CMPLE: 11, // r[rd] = r[ra] <= r[rb] ? 1 : 0
  CMPGT: 12, // r[rd] = r[ra] > r[rb] ? 1 : 0
  CMPGE: 13, // r[rd] = r[ra] >= r[rb] ? 1 : 0
  AND: 14, // r[rd] = r[ra] !== 0 && r[rb] !== 0 ? 1 : 0
  OR: 15, // r[rd] = r[ra] !== 0 || r[rb] !== 0 ? 1 : 0
  JMP: 16, // pc = imm14
  JZ: 17, // if (r[ra] === 0) pc = imm14
  CALL_HOST: 18, // hostCall(capBitIdx=imm14, arg0=r[ra], arg1=r[rb]) -> r[rd]
  EMIT: 19, // emit event id imm14 with payload r[ra]
  RET: 20, // return r[ra]
  HALT: 63,
} as const;

const VALID_OPCODE_SET = new Set<number>(Object.values(MBIN2_OPCODES));
const CAP_BY_INDEX: MungilCapabilityName[] = ['audio', 'spawn', 'hud', 'camera', 'quest', 'particle'];

// ============================================================================
// 1. LEXER & BOUNDED AST
// ============================================================================

type TokenKind =
  | 'ident'
  | 'number'
  | 'fixed'
  | 'string'
  | 'op'
  | 'punct'
  | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  line: number;
  col: number;
}

export type MungilExpr =
  | { kind: 'int'; value: number; line: number }
  | { kind: 'fixed'; valueQ8: number; line: number }
  | { kind: 'bool'; value: boolean; line: number }
  | { kind: 'str_id'; value: string; idHash: number; line: number }
  | { kind: 'var'; name: string; line: number }
  | { kind: 'binary'; op: string; left: MungilExpr; right: MungilExpr; line: number };

export type MungilStmt =
  | { kind: 'cap'; cap: MungilCapabilityName; line: number }
  | { kind: 'let'; name: string; declType: MungilType; init: MungilExpr; line: number }
  | { kind: 'assign'; name: string; expr: MungilExpr; line: number }
  | { kind: 'if'; cond: MungilExpr; thenBody: MungilStmt[]; elseBody: MungilStmt[]; line: number }
  | { kind: 'repeat'; count: number; body: MungilStmt[]; line: number }
  | { kind: 'call_host'; cap: MungilCapabilityName; arg0: MungilExpr; arg1?: MungilExpr; line: number }
  | { kind: 'emit'; eventId: number; payload?: MungilExpr; line: number }
  | { kind: 'return'; expr: MungilExpr; line: number }
  | { kind: 'halt'; line: number };

export interface MungilAstProgram {
  statements: MungilStmt[];
  nodeCount: number;
  maxDepth: number;
}

function hashStrId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) & 0x7fff;
}

function tokenizeMungil(source: string): { tokens: Token[]; errors: string[] } {
  if (source.length > MBIN2_MAX_SOURCE_CHARS) {
    return {
      tokens: [{ kind: 'eof', value: '', line: 1, col: 1 }],
      errors: [`Source exceeds maximum ${MBIN2_MAX_SOURCE_CHARS} characters`],
    };
  }
  const tokens: Token[] = [];
  const errors: string[] = [];
  let line = 1;
  let col = 1;
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
      col = 1;
      i++;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === ';') {
      col++;
      i++;
      continue;
    }
    // Line comments (# or //)
    if (ch === '#' || (ch === '/' && source[i + 1] === '/')) {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (tokens.length >= MBIN2_MAX_TOKENS) {
      errors.push(`Line ${line}: token limit (${MBIN2_MAX_TOKENS}) exceeded`);
      break;
    }

    // String literal -> hashed str_id
    if (ch === '"') {
      const startCol = col;
      i++;
      col++;
      let strVal = '';
      while (i < source.length && source[i] !== '"' && source[i] !== '\n') {
        strVal += source[i++];
        col++;
      }
      if (source[i] !== '"') {
        errors.push(`Line ${line}:${startCol}: unterminated string literal`);
      } else {
        i++;
        col++;
      }
      tokens.push({ kind: 'string', value: strVal.slice(0, 64), line, col: startCol });
      continue;
    }

    // Numbers (integer or fixed Q8.8 with decimal)
    if ((ch >= '0' && ch <= '9') || (ch === '-' && source[i + 1] >= '0' && source[i + 1] <= '9')) {
      const startCol = col;
      let numStr = ch;
      i++;
      col++;
      let hasDot = false;
      while (i < source.length) {
        const c = source[i];
        if (c >= '0' && c <= '9') {
          numStr += c;
          i++;
          col++;
        } else if (c === '.' && !hasDot) {
          hasDot = true;
          numStr += c;
          i++;
          col++;
        } else {
          break;
        }
      }
      tokens.push({ kind: hasDot ? 'fixed' : 'number', value: numStr, line, col: startCol });
      continue;
    }

    // Identifiers & keywords
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      const startCol = col;
      let id = '';
      while (i < source.length) {
        const c = source[i];
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_') {
          id += c;
          i++;
          col++;
        } else {
          break;
        }
      }
      tokens.push({ kind: 'ident', value: id, line, col: startCol });
      continue;
    }

    // Two-char operators
    const two = source.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||') {
      tokens.push({ kind: 'op', value: two, line, col });
      i += 2;
      col += 2;
      continue;
    }

    // Single-char operators & punctuation
    if ('+-*/<>='.includes(ch)) {
      tokens.push({ kind: 'op', value: ch, line, col });
      i++;
      col++;
      continue;
    }
    if ('(){}:,.'.includes(ch)) {
      tokens.push({ kind: 'punct', value: ch, line, col });
      i++;
      col++;
      continue;
    }

    errors.push(`Line ${line}:${col}: unexpected character "${ch}"`);
    i++;
    col++;
  }

  tokens.push({ kind: 'eof', value: '', line, col });
  return { tokens, errors };
}

export function parseTypedMungil(source: string): { ast: MungilAstProgram; errors: string[] } {
  const { tokens, errors } = tokenizeMungil(source);
  let pos = 0;
  let nodeCount = 0;
  let maxDepth = 0;

  const peek = () => tokens[pos] ?? tokens[tokens.length - 1];
  const consume = () => tokens[pos++] ?? tokens[tokens.length - 1];
  const trackNode = (depth: number, line: number): boolean => {
    nodeCount++;
    if (depth > maxDepth) maxDepth = depth;
    if (nodeCount > MBIN2_MAX_AST_NODES) {
      errors.push(`Line ${line}: AST node limit (${MBIN2_MAX_AST_NODES}) exceeded`);
      return false;
    }
    if (depth > MBIN2_MAX_AST_DEPTH) {
      errors.push(`Line ${line}: nesting depth (${MBIN2_MAX_AST_DEPTH}) exceeded`);
      return false;
    }
    return true;
  };

  const expect = (kind: TokenKind, val?: string): Token | null => {
    const t = peek();
    if (t.kind === kind && (val === undefined || t.value === val)) {
      return consume();
    }
    errors.push(`Line ${t.line}:${t.col}: expected ${val ?? kind}, found "${t.value || t.kind}"`);
    return null;
  };

  const parsePrimary = (depth: number): MungilExpr => {
    const t = peek();
    trackNode(depth, t.line);
    if (t.kind === 'number') {
      consume();
      return { kind: 'int', value: Number.parseInt(t.value, 10) | 0, line: t.line };
    }
    if (t.kind === 'fixed') {
      consume();
      const f = Number.parseFloat(t.value);
      return { kind: 'fixed', valueQ8: Math.round((Number.isFinite(f) ? f : 0) * 256) | 0, line: t.line };
    }
    if (t.kind === 'string') {
      consume();
      return { kind: 'str_id', value: t.value, idHash: hashStrId(t.value), line: t.line };
    }
    if (t.kind === 'ident') {
      consume();
      if (t.value === 'true') return { kind: 'bool', value: true, line: t.line };
      if (t.value === 'false') return { kind: 'bool', value: false, line: t.line };
      return { kind: 'var', name: t.value, line: t.line };
    }
    if (t.kind === 'punct' && t.value === '(') {
      consume();
      const inner = parseExpr(depth + 1);
      expect('punct', ')');
      return inner;
    }
    errors.push(`Line ${t.line}:${t.col}: unexpected token "${t.value || t.kind}" in expression`);
    consume();
    return { kind: 'int', value: 0, line: t.line };
  };

  const parseMul = (depth: number): MungilExpr => {
    let left = parsePrimary(depth);
    while (peek().kind === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume();
      const right = parsePrimary(depth + 1);
      left = { kind: 'binary', op: op.value, left, right, line: op.line };
    }
    return left;
  };

  const parseAdd = (depth: number): MungilExpr => {
    let left = parseMul(depth);
    while (peek().kind === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume();
      const right = parseMul(depth + 1);
      left = { kind: 'binary', op: op.value, left, right, line: op.line };
    }
    return left;
  };

  const parseCmp = (depth: number): MungilExpr => {
    let left = parseAdd(depth);
    while (peek().kind === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(peek().value)) {
      const op = consume();
      const right = parseAdd(depth + 1);
      left = { kind: 'binary', op: op.value, left, right, line: op.line };
    }
    return left;
  };

  const parseExpr = (depth: number): MungilExpr => {
    let left = parseCmp(depth);
    while (peek().kind === 'op' && (peek().value === '&&' || peek().value === '||')) {
      const op = consume();
      const right = parseCmp(depth + 1);
      left = { kind: 'binary', op: op.value, left, right, line: op.line };
    }
    return left;
  };

  const parseBlock = (depth: number): MungilStmt[] => {
    const out: MungilStmt[] = [];
    if (!expect('punct', '{')) return out;
    while (peek().kind !== 'eof' && !(peek().kind === 'punct' && peek().value === '}')) {
      const st = parseStatement(depth + 1);
      if (st) out.push(st);
      if (nodeCount > MBIN2_MAX_AST_NODES) break;
    }
    expect('punct', '}');
    return out;
  };

  const parseStatement = (depth: number): MungilStmt | null => {
    const t = peek();
    if (!trackNode(depth, t.line)) return null;

    if (t.kind === 'ident' && t.value === 'cap') {
      consume();
      const cTok = expect('ident');
      const capName = (cTok?.value ?? '') as MungilCapabilityName;
      if (!(capName in CAPABILITY_BITS)) {
        errors.push(`Line ${t.line}: unknown capability "${cTok?.value ?? ''}"`);
        return null;
      }
      return { kind: 'cap', cap: capName, line: t.line };
    }

    if (t.kind === 'ident' && t.value === 'let') {
      consume();
      const nameTok = expect('ident');
      expect('punct', ':');
      const typeTok = expect('ident');
      const declType = (typeTok?.value ?? 'int') as MungilType;
      if (!['int', 'fixed', 'bool', 'str_id'].includes(declType)) {
        errors.push(`Line ${t.line}: unknown type "${typeTok?.value ?? ''}"`);
      }
      expect('op', '=');
      const init = parseExpr(depth + 1);
      return { kind: 'let', name: nameTok?.value ?? '_', declType, init, line: t.line };
    }

    if (t.kind === 'ident' && t.value === 'if') {
      consume();
      expect('punct', '(');
      const cond = parseExpr(depth + 1);
      expect('punct', ')');
      const thenBody = parseBlock(depth + 1);
      let elseBody: MungilStmt[] = [];
      if (peek().kind === 'ident' && peek().value === 'else') {
        consume();
        elseBody = parseBlock(depth + 1);
      }
      return { kind: 'if', cond, thenBody, elseBody, line: t.line };
    }

    if (t.kind === 'ident' && t.value === 'repeat') {
      consume();
      expect('punct', '(');
      const countTok = expect('number');
      const rawCount = countTok ? Number.parseInt(countTok.value, 10) : 1;
      if (!Number.isFinite(rawCount) || rawCount < 1 || rawCount > 32) {
        errors.push(`Line ${t.line}: repeat count must be bounded 1..32`);
      }
      expect('punct', ')');
      const body = parseBlock(depth + 1);
      return { kind: 'repeat', count: Math.max(1, Math.min(32, rawCount || 1)), body, line: t.line };
    }

    if (t.kind === 'ident' && t.value === 'call') {
      consume();
      const hostTok = expect('ident', 'host');
      expect('punct', '.');
      const capTok = expect('ident');
      const capName = (capTok?.value ?? '') as MungilCapabilityName;
      if (!hostTok || !(capName in CAPABILITY_BITS)) {
        errors.push(`Line ${t.line}: invalid host capability "host.${capTok?.value ?? ''}"`);
      }
      expect('punct', '(');
      const arg0 = parseExpr(depth + 1);
      let arg1: MungilExpr | undefined;
      if (peek().kind === 'punct' && peek().value === ',') {
        consume();
        arg1 = parseExpr(depth + 1);
      }
      expect('punct', ')');
      return { kind: 'call_host', cap: capName, arg0, arg1, line: t.line };
    }

    if (t.kind === 'ident' && t.value === 'emit') {
      consume();
      const idTok = expect('number');
      const eventId = idTok ? Number.parseInt(idTok.value, 10) : 0;
      let payload: MungilExpr | undefined;
      if (peek().kind === 'punct' && peek().value === ',') {
        consume();
        payload = parseExpr(depth + 1);
      }
      return { kind: 'emit', eventId: Math.max(0, Math.min(1023, eventId | 0)), payload, line: t.line };
    }

    if (t.kind === 'ident' && t.value === 'return') {
      consume();
      const expr = parseExpr(depth + 1);
      return { kind: 'return', expr, line: t.line };
    }

    if (t.kind === 'ident' && t.value === 'halt') {
      consume();
      return { kind: 'halt', line: t.line };
    }

    if (t.kind === 'ident') {
      const nameTok = consume();
      expect('op', '=');
      const expr = parseExpr(depth + 1);
      return { kind: 'assign', name: nameTok.value, expr, line: t.line };
    }

    errors.push(`Line ${t.line}: unexpected statement token "${t.value || t.kind}"`);
    consume();
    return null;
  };

  const statements: MungilStmt[] = [];
  while (peek().kind !== 'eof' && nodeCount <= MBIN2_MAX_AST_NODES) {
    const st = parseStatement(1);
    if (st) statements.push(st);
  }

  return {
    ast: { statements, nodeCount, maxDepth },
    errors,
  };
}

// ============================================================================
// 2. SEMANTIC VALIDATION & DETERMINISTIC TYPED IR
// ============================================================================

export interface SemanticValidationResult {
  valid: boolean;
  errors: string[];
  declaredCaps: MungilCapabilityName[];
  capMask: number;
  symbolTypes: Record<string, MungilType>;
}

export interface TypedIrInstr {
  op: keyof typeof MBIN2_OPCODES;
  typeTag: MungilType;
  rd: number;
  ra: number;
  rb: number;
  imm14: number;
  label?: string;
}

export interface TypedIrProgram {
  capMask: number;
  constants: number[];
  instructions: TypedIrInstr[];
  symbolRegisters: Record<string, number>;
}

export function validateMungilSemantics(ast: MungilAstProgram): SemanticValidationResult {
  const errors: string[] = [];
  const capSet = new Set<MungilCapabilityName>();
  const symbols = new Map<string, MungilType>();

  const inferExprType = (expr: MungilExpr): MungilType => {
    switch (expr.kind) {
      case 'int':
        return 'int';
      case 'fixed':
        return 'fixed';
      case 'bool':
        return 'bool';
      case 'str_id':
        return 'str_id';
      case 'var': {
        const t = symbols.get(expr.name);
        if (!t) {
          errors.push(`Line ${expr.line}: undeclared identifier "${expr.name}"`);
          return 'int';
        }
        return t;
      }
      case 'binary': {
        const lt = inferExprType(expr.left);
        const rt = inferExprType(expr.right);
        if (expr.op === '/' && expr.right.kind === 'int' && expr.right.value === 0) {
          errors.push(`Line ${expr.line}: compile-time division by zero`);
        }
        if (expr.op === '&&' || expr.op === '||') {
          if (lt !== 'bool' || rt !== 'bool') {
            errors.push(`Line ${expr.line}: logical "${expr.op}" requires bool operands`);
          }
          return 'bool';
        }
        if (['==', '!=', '<', '<=', '>', '>='].includes(expr.op)) {
          if (lt !== rt && !((lt === 'int' && rt === 'fixed') || (lt === 'fixed' && rt === 'int'))) {
            errors.push(`Line ${expr.line}: incompatible comparison types ${lt} vs ${rt}`);
          }
          return 'bool';
        }
        if (lt === 'bool' || rt === 'bool' || lt === 'str_id' || rt === 'str_id') {
          errors.push(`Line ${expr.line}: arithmetic "${expr.op}" invalid on ${lt}/${rt}`);
          return 'int';
        }
        return lt === 'fixed' || rt === 'fixed' ? 'fixed' : 'int';
      }
    }
  };

  const checkBlock = (stmts: MungilStmt[]) => {
    for (const s of stmts) {
      switch (s.kind) {
        case 'cap':
          capSet.add(s.cap);
          break;
        case 'let': {
          if (symbols.has(s.name)) {
            errors.push(`Line ${s.line}: duplicate variable "${s.name}"`);
          }
          const inferred = inferExprType(s.init);
          if (inferred !== s.declType && !(s.declType === 'fixed' && inferred === 'int')) {
            errors.push(`Line ${s.line}: cannot assign ${inferred} to "${s.name}: ${s.declType}"`);
          }
          symbols.set(s.name, s.declType);
          break;
        }
        case 'assign': {
          const targetType = symbols.get(s.name);
          if (!targetType) {
            errors.push(`Line ${s.line}: assignment to undeclared variable "${s.name}"`);
            break;
          }
          const inferred = inferExprType(s.expr);
          if (inferred !== targetType && !(targetType === 'fixed' && inferred === 'int')) {
            errors.push(`Line ${s.line}: cannot assign ${inferred} to "${s.name}: ${targetType}"`);
          }
          break;
        }
        case 'if': {
          const ct = inferExprType(s.cond);
          if (ct !== 'bool') {
            errors.push(`Line ${s.line}: if condition must evaluate to bool, got ${ct}`);
          }
          checkBlock(s.thenBody);
          checkBlock(s.elseBody);
          break;
        }
        case 'repeat':
          checkBlock(s.body);
          break;
        case 'call_host': {
          if (!capSet.has(s.cap)) {
            errors.push(`Line ${s.line}: missing capability declaration "cap ${s.cap}" for host.${s.cap}(...)`);
          }
          inferExprType(s.arg0);
          if (s.arg1) inferExprType(s.arg1);
          break;
        }
        case 'emit':
          if (s.payload) inferExprType(s.payload);
          break;
        case 'return':
          inferExprType(s.expr);
          break;
        case 'halt':
          break;
      }
    }
  };

  checkBlock(ast.statements);

  let capMask = 0;
  for (const c of capSet) {
    capMask |= CAPABILITY_BITS[c];
  }

  return {
    valid: errors.length === 0,
    errors,
    declaredCaps: Array.from(capSet),
    capMask,
    symbolTypes: Object.fromEntries(symbols.entries()),
  };
}

export function lowerAstToTypedIr(ast: MungilAstProgram, sem: SemanticValidationResult): { ir: TypedIrProgram; errors: string[] } {
  const errors: string[] = [];
  const constants: number[] = [];
  const constIndex = new Map<number, number>();
  const instructions: TypedIrInstr[] = [];
  const symbolRegisters: Record<string, number> = {};

  // Registers r0..r9 for user variables, r10..r14 for temporaries, r15 for return value
  let nextUserReg = 0;
  const allocUserReg = (name: string): number => {
    if (symbolRegisters[name] !== undefined) return symbolRegisters[name];
    if (nextUserReg >= 10) {
      errors.push(`Register budget exceeded (max 10 variables; got "${name}")`);
      return 9;
    }
    const r = nextUserReg++;
    symbolRegisters[name] = r;
    return r;
  };

  let tempCursor = 10;
  const allocTemp = (): number => {
    const r = tempCursor;
    tempCursor = tempCursor >= 14 ? 10 : tempCursor + 1;
    return r;
  };

  const internConst = (val: number): number => {
    const intVal = val | 0;
    const existing = constIndex.get(intVal);
    if (existing !== undefined) return existing;
    const idx = constants.length;
    constants.push(intVal);
    constIndex.set(intVal, idx);
    return idx;
  };

  const emitIr = (instr: TypedIrInstr) => {
    if (instructions.length >= MBIN2_MAX_IR_INSTR) {
      errors.push(`IR instruction cap (${MBIN2_MAX_IR_INSTR}) exceeded`);
      return;
    }
    instructions.push(instr);
  };

  const emitExpr = (expr: MungilExpr, targetReg?: number): { reg: number; typeTag: MungilType } => {
    const dst = targetReg ?? allocTemp();
    switch (expr.kind) {
      case 'int': {
        if (expr.value >= -4096 && expr.value <= 4095) {
          emitIr({ op: 'LOADI', typeTag: 'int', rd: dst, ra: 0, rb: 0, imm14: expr.value });
        } else {
          const k = internConst(expr.value);
          emitIr({ op: 'LOADK', typeTag: 'int', rd: dst, ra: 0, rb: 0, imm14: k });
        }
        return { reg: dst, typeTag: 'int' };
      }
      case 'fixed': {
        const k = internConst(expr.valueQ8);
        emitIr({ op: 'LOADK', typeTag: 'fixed', rd: dst, ra: 0, rb: 0, imm14: k });
        return { reg: dst, typeTag: 'fixed' };
      }
      case 'bool': {
        emitIr({ op: 'LOADI', typeTag: 'bool', rd: dst, ra: 0, rb: 0, imm14: expr.value ? 1 : 0 });
        return { reg: dst, typeTag: 'bool' };
      }
      case 'str_id': {
        emitIr({ op: 'LOADI', typeTag: 'str_id', rd: dst, ra: 0, rb: 0, imm14: expr.idHash });
        return { reg: dst, typeTag: 'str_id' };
      }
      case 'var': {
        const src = allocUserReg(expr.name);
        const typeTag = sem.symbolTypes[expr.name] ?? 'int';
        if (targetReg !== undefined && targetReg !== src) {
          emitIr({ op: 'MOV', typeTag, rd: dst, ra: src, rb: 0, imm14: 0 });
          return { reg: dst, typeTag };
        }
        return { reg: src, typeTag };
      }
      case 'binary': {
        const left = emitExpr(expr.left);
        const right = emitExpr(expr.right);
        const opMap: Record<string, keyof typeof MBIN2_OPCODES> = {
          '+': 'ADD',
          '-': 'SUB',
          '*': 'MUL',
          '/': 'DIV',
          '==': 'CMPEQ',
          '!=': 'CMPNE',
          '<': 'CMPLT',
          '<=': 'CMPLE',
          '>': 'CMPGT',
          '>=': 'CMPGE',
          '&&': 'AND',
          '||': 'OR',
        };
        const irOp = opMap[expr.op] ?? 'ADD';
        const outType: MungilType = ['==', '!=', '<', '<=', '>', '>=', '&&', '||'].includes(expr.op)
          ? 'bool'
          : left.typeTag === 'fixed' || right.typeTag === 'fixed'
            ? 'fixed'
            : 'int';
        emitIr({ op: irOp, typeTag: outType, rd: dst, ra: left.reg, rb: right.reg, imm14: 0 });
        return { reg: dst, typeTag: outType };
      }
    }
  };

  const emitBlock = (stmts: MungilStmt[]) => {
    for (const s of stmts) {
      switch (s.kind) {
        case 'cap':
          break;
        case 'let': {
          const r = allocUserReg(s.name);
          const res = emitExpr(s.init, r);
          if (s.declType === 'fixed' && res.typeTag === 'int') {
            const k = internConst(256);
            const tmp = allocTemp();
            emitIr({ op: 'LOADK', typeTag: 'int', rd: tmp, ra: 0, rb: 0, imm14: k });
            emitIr({ op: 'MUL', typeTag: 'fixed', rd: r, ra: r, rb: tmp, imm14: 0 });
          }
          break;
        }
        case 'assign': {
          const r = allocUserReg(s.name);
          emitExpr(s.expr, r);
          break;
        }
        case 'if': {
          const cond = emitExpr(s.cond);
          const jzIdx = instructions.length;
          emitIr({ op: 'JZ', typeTag: 'bool', rd: 0, ra: cond.reg, rb: 0, imm14: 0 });
          emitBlock(s.thenBody);
          if (s.elseBody.length > 0) {
            const jmpIdx = instructions.length;
            emitIr({ op: 'JMP', typeTag: 'int', rd: 0, ra: 0, rb: 0, imm14: 0 });
            instructions[jzIdx].imm14 = instructions.length;
            emitBlock(s.elseBody);
            instructions[jmpIdx].imm14 = instructions.length;
          } else {
            instructions[jzIdx].imm14 = instructions.length;
          }
          break;
        }
        case 'repeat': {
          // Bounded compile-time unrolling up to 32 iterations prevents infinite back-edges completely
          for (let k = 0; k < s.count; k++) {
            emitBlock(s.body);
          }
          break;
        }
        case 'call_host': {
          const a0 = emitExpr(s.arg0);
          const a1 = s.arg1 ? emitExpr(s.arg1) : { reg: 0, typeTag: 'int' as MungilType };
          const capIdx = CAP_BY_INDEX.indexOf(s.cap);
          emitIr({
            op: 'CALL_HOST',
            typeTag: 'int',
            rd: 15,
            ra: a0.reg,
            rb: a1.reg,
            imm14: Math.max(0, capIdx),
          });
          break;
        }
        case 'emit': {
          const pay = s.payload ? emitExpr(s.payload) : { reg: 0, typeTag: 'int' as MungilType };
          emitIr({ op: 'EMIT', typeTag: 'int', rd: 0, ra: pay.reg, rb: 0, imm14: s.eventId });
          break;
        }
        case 'return': {
          const res = emitExpr(s.expr, 15);
          emitIr({ op: 'RET', typeTag: res.typeTag, rd: 15, ra: res.reg, rb: 0, imm14: 0 });
          break;
        }
        case 'halt': {
          emitIr({ op: 'HALT', typeTag: 'int', rd: 0, ra: 0, rb: 0, imm14: 0 });
          break;
        }
      }
    }
  };

  emitBlock(ast.statements);
  // Guarantee terminal HALT so every jump target resolves inside bounds
  const last = instructions[instructions.length - 1];
  if (!last || (last.op !== 'HALT' && last.op !== 'RET')) {
    emitIr({ op: 'HALT', typeTag: 'int', rd: 0, ra: 0, rb: 0, imm14: 0 });
  }

  return {
    ir: {
      capMask: sem.capMask,
      constants,
      instructions,
      symbolRegisters,
    },
    errors,
  };
}

// ============================================================================
// 3. MBIN2 v2 LOWERING & VERIFIER
// ============================================================================

export interface TypedIrOptimizationReport {
  beforeInstrCount: number;
  afterInstrCount: number;
  eliminatedNopsAndSelfMoves: number;
  foldedConstants: number;
}

const OPCODE_NAMES_BY_CODE = new Map<number, string>(
  Object.entries(MBIN2_OPCODES).map(([name, code]) => [code, name])
);

function isSignedImm14(v: number): boolean {
  return Number.isInteger(v) && v >= -4096 && v <= 4095;
}

function isRegDeadAfter(instrs: TypedIrInstr[], startPc: number, reg: number): boolean {
  for (let i = startPc; i < instrs.length; i++) {
    const ins = instrs[i];
    const readsA =
      ins.op === 'MOV' ||
      ins.op === 'ADD' ||
      ins.op === 'SUB' ||
      ins.op === 'MUL' ||
      ins.op === 'DIV' ||
      ins.op === 'CMPEQ' ||
      ins.op === 'CMPNE' ||
      ins.op === 'CMPLT' ||
      ins.op === 'CMPLE' ||
      ins.op === 'CMPGT' ||
      ins.op === 'CMPGE' ||
      ins.op === 'AND' ||
      ins.op === 'OR' ||
      ins.op === 'JZ' ||
      ins.op === 'CALL_HOST' ||
      ins.op === 'EMIT' ||
      ins.op === 'RET';
    const readsB =
      ins.op === 'ADD' ||
      ins.op === 'SUB' ||
      ins.op === 'MUL' ||
      ins.op === 'DIV' ||
      ins.op === 'CMPEQ' ||
      ins.op === 'CMPNE' ||
      ins.op === 'CMPLT' ||
      ins.op === 'CMPLE' ||
      ins.op === 'CMPGT' ||
      ins.op === 'CMPGE' ||
      ins.op === 'AND' ||
      ins.op === 'OR' ||
      ins.op === 'CALL_HOST';
    if ((readsA && ins.ra === reg) || (readsB && ins.rb === reg)) return false;
    if (ins.op === 'JMP' || ins.op === 'JZ') return false;
    const writesRd =
      ins.op !== 'NOP' &&
      ins.op !== 'EMIT' &&
      ins.op !== 'RET' &&
      ins.op !== 'HALT';
    if (writesRd && ins.rd === reg) return true;
  }
  return true;
}

/**
 * Performs safe basic-block constant folding, dead temp elimination, and self-move/NOP removal
 * while remapping every JMP/JZ branch target deterministically.
 */
export function optimizeTypedIr(ir: TypedIrProgram): {
  ir: TypedIrProgram;
  report: TypedIrOptimizationReport;
} {
  const beforeInstrCount = ir.instructions.length;
  const working: Array<TypedIrInstr | null> = ir.instructions.map((ins) => ({ ...ins }));
  const branchTargets = new Set<number>();
  for (const ins of working) {
    if (ins && (ins.op === 'JMP' || ins.op === 'JZ')) {
      branchTargets.add(ins.imm14);
    }
  }

  let eliminatedNopsAndSelfMoves = 0;
  let foldedConstants = 0;

  for (let i = 0; i < working.length; i++) {
    const ins = working[i];
    if (!ins) continue;

    // 1. Remove NOP or redundant self-MOV (except if sole remaining terminal)
    if ((ins.op === 'NOP' || (ins.op === 'MOV' && ins.rd === ins.ra)) && i < working.length - 1) {
      working[i] = null;
      eliminatedNopsAndSelfMoves += 1;
      continue;
    }

    // 2. Fold LOADI + LOADI + pure binary ALU/CMP within one basic block when temp operands are dead afterward
    if (
      i + 2 < working.length &&
      !branchTargets.has(i + 1) &&
      !branchTargets.has(i + 2)
    ) {
      const a = working[i];
      const b = working[i + 1];
      const c = working[i + 2];
      if (
        a &&
        b &&
        c &&
        a.op === 'LOADI' &&
        b.op === 'LOADI' &&
        a.rd !== b.rd &&
        a.rd >= 10 &&
        b.rd >= 10 &&
        c.ra === a.rd &&
        c.rb === b.rd
      ) {
        let folded: number | null = null;
        if (c.op === 'ADD') folded = (a.imm14 + b.imm14) | 0;
        else if (c.op === 'SUB') folded = (a.imm14 - b.imm14) | 0;
        else if (c.op === 'MUL') folded = Math.imul(a.imm14, b.imm14) | 0;
        else if (c.op === 'CMPEQ') folded = a.imm14 === b.imm14 ? 1 : 0;
        else if (c.op === 'CMPNE') folded = a.imm14 !== b.imm14 ? 1 : 0;
        else if (c.op === 'CMPLT') folded = a.imm14 < b.imm14 ? 1 : 0;
        else if (c.op === 'CMPLE') folded = a.imm14 <= b.imm14 ? 1 : 0;
        else if (c.op === 'CMPGT') folded = a.imm14 > b.imm14 ? 1 : 0;
        else if (c.op === 'CMPGE') folded = a.imm14 >= b.imm14 ? 1 : 0;
        else if (c.op === 'AND') folded = a.imm14 !== 0 && b.imm14 !== 0 ? 1 : 0;
        else if (c.op === 'OR') folded = a.imm14 !== 0 || b.imm14 !== 0 ? 1 : 0;

        if (
          folded !== null &&
          isSignedImm14(folded) &&
          (c.rd === a.rd || isRegDeadAfter(ir.instructions, i + 3, a.rd)) &&
          (c.rd === b.rd || isRegDeadAfter(ir.instructions, i + 3, b.rd))
        ) {
          working[i] = null;
          working[i + 1] = null;
          working[i + 2] = { op: 'LOADI', typeTag: c.typeTag, rd: c.rd, ra: 0, rb: 0, imm14: folded };
          foldedConstants += 1;
          eliminatedNopsAndSelfMoves += 2;
          continue;
        }
      }
    }

    // 3. Fuse dead-temp compute + immediate MOV rd, temp -> compute directly into rd
    if (i + 1 < working.length && !branchTargets.has(i + 1)) {
      const a = working[i];
      const b = working[i + 1];
      if (
        a &&
        b &&
        b.op === 'MOV' &&
        a.rd >= 10 &&
        a.rd < 15 &&
        b.ra === a.rd &&
        a.op !== 'CALL_HOST' &&
        a.op !== 'JMP' &&
        a.op !== 'JZ' &&
        a.op !== 'EMIT' &&
        a.op !== 'RET' &&
        a.op !== 'HALT' &&
        isRegDeadAfter(ir.instructions, i + 2, a.rd)
      ) {
        a.rd = b.rd;
        working[i + 1] = null;
        eliminatedNopsAndSelfMoves += 1;
      }
    }
  }

  // Build compacted instruction stream + exact old->new index map
  const compacted: TypedIrInstr[] = [];
  const oldToNew = new Int32Array(working.length + 1);
  for (let i = 0; i < working.length; i++) {
    oldToNew[i] = compacted.length;
    const item = working[i];
    if (item) compacted.push(item);
  }
  oldToNew[working.length] = Math.max(0, compacted.length - 1);

  for (let i = 0; i < compacted.length; i++) {
    const ins = compacted[i];
    if (ins.op === 'JMP' || ins.op === 'JZ') {
      const clampedOld = Math.max(0, Math.min(working.length, ins.imm14));
      ins.imm14 = Math.max(0, Math.min(compacted.length - 1, oldToNew[clampedOld]));
    }
  }

  return {
    ir: {
      capMask: ir.capMask,
      constants: ir.constants,
      instructions: compacted,
      symbolRegisters: ir.symbolRegisters,
    },
    report: {
      beforeInstrCount,
      afterInstrCount: compacted.length,
      eliminatedNopsAndSelfMoves,
      foldedConstants,
    },
  };
}

export interface Mbin2Header {
  version: number;
  flags: number;
  capMask: number;
  constCount: number;
  instrCount: number;
  entryPc: number;
  crc32: number;
  crc32Hex: string;
  totalBytes: number;
}

export interface Mbin2VerificationResult {
  valid: boolean;
  errors: string[];
  header?: Mbin2Header;
}

export interface Mbin2CompileResult {
  ok: boolean;
  source: string;
  ast: MungilAstProgram;
  semantics: SemanticValidationResult;
  ir: TypedIrProgram;
  irOptimization: TypedIrOptimizationReport;
  disassembly: string;
  binary: Uint8Array;
  verification: Mbin2VerificationResult;
  errors: string[];
}

function packWord(op: number, rd: number, ra: number, rb: number, imm14: number): number {
  const signedImm = imm14 < 0 ? (imm14 & 0x3fff) : (imm14 & 0x3fff);
  return (((op & 0x3f) << 26) | ((rd & 0xf) << 22) | ((ra & 0xf) << 18) | ((rb & 0xf) << 14) | signedImm) >>> 0;
}

function signExtend14(v: number): number {
  const masked = v & 0x3fff;
  return (masked & 0x2000) !== 0 ? masked - 0x4000 : masked;
}

export function lowerTypedIrToMbin2(ir: TypedIrProgram): Uint8Array {
  const constCount = Math.min(256, ir.constants.length);
  const instrCount = Math.min(MBIN2_MAX_IR_INSTR, ir.instructions.length);
  const totalBytes = MBIN2_HEADER_BYTES + constCount * 4 + instrCount * 4;
  if (totalBytes > MBIN2_MAX_BYTES) {
    throw new Error(`MBIN2 v2 binary exceeds ${MBIN2_MAX_BYTES} byte limit (${totalBytes})`);
  }

  const out = new Uint8Array(totalBytes);
  out[0] = MBIN2_MAGIC[0];
  out[1] = MBIN2_MAGIC[1];
  out[2] = MBIN2_MAGIC[2];
  out[3] = MBIN2_MAGIC[3];
  writeU16LE(out, 4, MBIN2_VERSION);
  writeU16LE(out, 6, 1); // flags bit0 = typed-ir verified lowering
  writeU16LE(out, 8, ir.capMask & ALL_CAPABILITIES_MASK);
  writeU16LE(out, 10, constCount);
  writeU16LE(out, 12, instrCount);
  writeU16LE(out, 14, 0); // entryPc
  writeU32LE(out, 16, 0); // reserved
  writeU32LE(out, 24, totalBytes);

  let off = MBIN2_HEADER_BYTES;
  for (let i = 0; i < constCount; i++) {
    writeI32LE(out, off, ir.constants[i] | 0);
    off += 4;
  }
  for (let i = 0; i < instrCount; i++) {
    const ins = ir.instructions[i];
    const word = packWord(MBIN2_OPCODES[ins.op], ins.rd, ins.ra, ins.rb, ins.imm14);
    writeU32LE(out, off, word);
    off += 4;
  }

  const crc = crc32Bytes(out, MBIN2_HEADER_BYTES, totalBytes - MBIN2_HEADER_BYTES);
  writeU32LE(out, 20, crc);
  return out;
}

/**
 * Strictly verifies MBIN2 v2 binary integrity, capability boundaries, register bounds, and jump targets.
 */
export function verifyMbin2Binary(bytes: Uint8Array): Mbin2VerificationResult {
  const errors: string[] = [];
  if (!bytes || bytes.length < MBIN2_HEADER_BYTES) {
    return { valid: false, errors: ['MBIN2: buffer smaller than 28-byte header'] };
  }
  if (bytes.length > MBIN2_MAX_BYTES) {
    return { valid: false, errors: [`MBIN2: buffer exceeds ${MBIN2_MAX_BYTES} bytes`] };
  }
  if (
    bytes[0] !== MBIN2_MAGIC[0] ||
    bytes[1] !== MBIN2_MAGIC[1] ||
    bytes[2] !== MBIN2_MAGIC[2] ||
    bytes[3] !== MBIN2_MAGIC[3]
  ) {
    return { valid: false, errors: ['MBIN2: invalid magic header (expected MBIN)'] };
  }

  const version = readU16LE(bytes, 4);
  if (version !== MBIN2_VERSION) {
    errors.push(`MBIN2: unsupported version ${version} (expected 2)`);
  }
  const flags = readU16LE(bytes, 6);
  const capMask = readU16LE(bytes, 8);
  if ((capMask & ~ALL_CAPABILITIES_MASK) !== 0) {
    errors.push(`MBIN2: unknown capability bits in mask 0x${capMask.toString(16)}`);
  }
  const constCount = readU16LE(bytes, 10);
  const instrCount = readU16LE(bytes, 12);
  const entryPc = readU16LE(bytes, 14);
  const expectedCrc = readU32LE(bytes, 20);
  const totalBytes = readU32LE(bytes, 24);

  if (totalBytes !== bytes.length) {
    errors.push(`MBIN2: header totalBytes (${totalBytes}) mismatch with buffer (${bytes.length})`);
  }
  const expectedSize = MBIN2_HEADER_BYTES + constCount * 4 + instrCount * 4;
  if (expectedSize !== bytes.length) {
    errors.push(`MBIN2: section size mismatch (expected ${expectedSize}, got ${bytes.length})`);
  }
  if (instrCount === 0 || instrCount > MBIN2_MAX_IR_INSTR) {
    errors.push(`MBIN2: instruction count ${instrCount} out of bounds (1..${MBIN2_MAX_IR_INSTR})`);
  }
  if (entryPc >= instrCount) {
    errors.push(`MBIN2: entryPc ${entryPc} out of instruction bounds`);
  }

  if (errors.length === 0) {
    const actualCrc = crc32Bytes(bytes, MBIN2_HEADER_BYTES, bytes.length - MBIN2_HEADER_BYTES);
    if (actualCrc !== expectedCrc) {
      errors.push(`MBIN2: CRC-32 mismatch (expected 0x${expectedCrc.toString(16)}, got 0x${actualCrc.toString(16)})`);
    }
  }

  let hasTerminal = false;
  if (errors.length === 0) {
    const codeStart = MBIN2_HEADER_BYTES + constCount * 4;
    for (let pc = 0; pc < instrCount; pc++) {
      const word = readU32LE(bytes, codeStart + pc * 4);
      const op = (word >>> 26) & 0x3f;
      const rd = (word >>> 22) & 0xf;
      const ra = (word >>> 18) & 0xf;
      const rb = (word >>> 14) & 0xf;
      const immU = word & 0x3fff;

      if (!VALID_OPCODE_SET.has(op)) {
        errors.push(`MBIN2 pc=${pc}: invalid opcode ${op}`);
        continue;
      }
      if (rd >= MBIN2_REGISTER_COUNT || ra >= MBIN2_REGISTER_COUNT || rb >= MBIN2_REGISTER_COUNT) {
        errors.push(`MBIN2 pc=${pc}: register out of bounds`);
      }
      if (op === MBIN2_OPCODES.LOADK && immU >= constCount) {
        errors.push(`MBIN2 pc=${pc}: constant index ${immU} >= constCount ${constCount}`);
      }
      if ((op === MBIN2_OPCODES.JMP || op === MBIN2_OPCODES.JZ) && immU >= instrCount) {
        errors.push(`MBIN2 pc=${pc}: branch target ${immU} >= instrCount ${instrCount}`);
      }
      if (op === MBIN2_OPCODES.JMP && immU === pc) {
        errors.push(`MBIN2 pc=${pc}: unconditional self-loop forbidden by sandbox verifier`);
      }
      if (op === MBIN2_OPCODES.CALL_HOST) {
        const capName = CAP_BY_INDEX[immU];
        if (!capName) {
          errors.push(`MBIN2 pc=${pc}: invalid host capability index ${immU}`);
        } else if ((capMask & CAPABILITY_BITS[capName]) === 0) {
          errors.push(`MBIN2 pc=${pc}: ungranted host capability "${capName}" not declared in header capMask`);
        }
      }
      if (op === MBIN2_OPCODES.HALT || op === MBIN2_OPCODES.RET) {
        hasTerminal = true;
      }
    }
    if (!hasTerminal) {
      errors.push('MBIN2: code stream contains no terminal HALT or RET instruction');
    }
  }

  const header: Mbin2Header = {
    version,
    flags,
    capMask,
    constCount,
    instrCount,
    entryPc,
    crc32: expectedCrc,
    crc32Hex: expectedCrc.toString(16).padStart(8, '0'),
    totalBytes,
  };

  return {
    valid: errors.length === 0,
    errors,
    header,
  };
}

/**
 * Disassembles a verified MBIN2 v2 binary into human-inspectable Mungil assembly listing.
 */
export function disassembleMbin2ToAsm(bytes: Uint8Array): string {
  const check = verifyMbin2Binary(bytes);
  if (!check.header) {
    return `; INVALID MBIN2: ${check.errors[0] ?? 'unreadable header'}`;
  }
  const h = check.header;
  const lines: string[] = [
    `; MBIN2 v${h.version} · caps=0x${h.capMask.toString(16)} · consts=${h.constCount} · instrs=${h.instrCount} · crc32=${h.crc32Hex}`,
  ];
  const consts: number[] = [];
  let off = MBIN2_HEADER_BYTES;
  for (let i = 0; i < h.constCount; i++) {
    const val = readI32LE(bytes, off);
    consts.push(val);
    lines.push(`.const k${i} = ${val}`);
    off += 4;
  }
  for (let pc = 0; pc < h.instrCount; pc++) {
    const word = readU32LE(bytes, off + pc * 4);
    const op = (word >>> 26) & 0x3f;
    const rd = (word >>> 22) & 0xf;
    const ra = (word >>> 18) & 0xf;
    const rb = (word >>> 14) & 0xf;
    const immU = word & 0x3fff;
    const name = OPCODE_NAMES_BY_CODE.get(op) ?? `OP_${op}`;
    const addr = String(pc).padStart(4, '0');
    if (op === MBIN2_OPCODES.LOADI) {
      lines.push(`${addr}: ${name} r${rd}, ${signExtend14(immU)}`);
    } else if (op === MBIN2_OPCODES.LOADK) {
      lines.push(`${addr}: ${name} r${rd}, k${immU} ; ${consts[immU] ?? 0}`);
    } else if (op === MBIN2_OPCODES.CALL_HOST) {
      const cap = CAP_BY_INDEX[immU] ?? `cap#${immU}`;
      lines.push(`${addr}: ${name} ${cap}(r${ra}, r${rb}) -> r${rd}`);
    } else if (op === MBIN2_OPCODES.JMP) {
      lines.push(`${addr}: ${name} ${String(immU).padStart(4, '0')}`);
    } else if (op === MBIN2_OPCODES.JZ) {
      lines.push(`${addr}: ${name} r${ra}, ${String(immU).padStart(4, '0')}`);
    } else if (op === MBIN2_OPCODES.EMIT) {
      lines.push(`${addr}: ${name} #${immU}, r${ra}`);
    } else if (op === MBIN2_OPCODES.MOV) {
      lines.push(`${addr}: ${name} r${rd}, r${ra}`);
    } else if (op === MBIN2_OPCODES.RET) {
      lines.push(`${addr}: ${name} r${ra}`);
    } else if (op === MBIN2_OPCODES.HALT || op === MBIN2_OPCODES.NOP) {
      lines.push(`${addr}: ${name}`);
    } else {
      lines.push(`${addr}: ${name} r${rd}, r${ra}, r${rb}`);
    }
  }
  return lines.join('\n');
}

export function compileTypedMungilToMbin2(source: string): Mbin2CompileResult {
  const { ast, errors: parseErrors } = parseTypedMungil(source);
  const semantics = validateMungilSemantics(ast);
  const { ir: rawIr, errors: irErrors } = lowerAstToTypedIr(ast, semantics);
  const { ir, report: irOptimization } = optimizeTypedIr(rawIr);
  const combinedErrors = [...parseErrors, ...semantics.errors, ...irErrors];

  let binary: Uint8Array = new Uint8Array(0);
  let verification: Mbin2VerificationResult = { valid: false, errors: combinedErrors };
  let disassembly = '';
  if (combinedErrors.length === 0) {
    binary = lowerTypedIrToMbin2(ir);
    verification = verifyMbin2Binary(binary);
    if (verification.valid) {
      disassembly = disassembleMbin2ToAsm(binary);
    }
  }

  return {
    ok: combinedErrors.length === 0 && verification.valid,
    source,
    ast,
    semantics,
    ir,
    irOptimization,
    disassembly,
    binary,
    verification,
    errors: [...combinedErrors, ...(verification.valid ? [] : verification.errors)],
  };
}

// ============================================================================
// 4. SANDBOXED REGISTER VM + CAPABILITY-MEDIATED HOST API
// ============================================================================

export interface Mbin2HostApi {
  onAudio?: (cueId: number, volumeQ8: number) => number;
  onSpawn?: (entityKind: number, xPos: number) => number;
  onHud?: (slotId: number, value: number) => number;
  onCamera?: (modeId: number, shakeIntensity: number) => number;
  onQuest?: (questStep: number, value: number) => number;
  onParticle?: (presetId: number, count: number) => number;
  onEmitEvent?: (eventId: number, payload: number) => void;
}

export interface Mbin2VmRunResult {
  verified: boolean;
  halted: boolean;
  trapped: boolean;
  trapReason?: string;
  steps: number;
  returnValue: number;
  registers: number[];
  hostCalls: Array<{ capability: MungilCapabilityName; arg0: number; arg1: number; result: number }>;
  emittedEvents: Array<{ eventId: number; payload: number }>;
}

/**
 * Executes a verified MBIN2 v2 binary in a bounded, capability-mediated 16-register VM.
 * Refuses to run unverified or tampered binaries.
 */
export function executeMbin2Vm(
  bytes: Uint8Array,
  hostApi: Mbin2HostApi = {},
  opts?: { maxSteps?: number; grantedCapMask?: number }
): Mbin2VmRunResult {
  const verification = verifyMbin2Binary(bytes);
  if (!verification.valid || !verification.header) {
    return {
      verified: false,
      halted: true,
      trapped: true,
      trapReason: verification.errors[0] ?? 'Verification failed',
      steps: 0,
      returnValue: 0,
      registers: [0, 0, 0, 0],
      hostCalls: [],
      emittedEvents: [],
    };
  }

  const header = verification.header;
  const maxSteps = Math.max(1, Math.min(MBIN2_MAX_GAS, Math.floor(opts?.maxSteps ?? MBIN2_DEFAULT_GAS)));
  const grantedMask = (opts?.grantedCapMask ?? ALL_CAPABILITIES_MASK) & ALL_CAPABILITIES_MASK;

  const regs = new Int32Array(MBIN2_REGISTER_COUNT);
  const consts = new Int32Array(header.constCount);
  let off = MBIN2_HEADER_BYTES;
  for (let i = 0; i < header.constCount; i++) {
    consts[i] = readI32LE(bytes, off);
    off += 4;
  }
  const codeStart = off;

  const hostCalls: Mbin2VmRunResult['hostCalls'] = [];
  const emittedEvents: Mbin2VmRunResult['emittedEvents'] = [];

  let pc = header.entryPc;
  let steps = 0;
  let halted = false;
  let trapped = false;
  let trapReason: string | undefined;

  while (pc >= 0 && pc < header.instrCount && steps < maxSteps) {
    const word = readU32LE(bytes, codeStart + pc * 4);
    const op = (word >>> 26) & 0x3f;
    const rd = (word >>> 22) & 0xf;
    const ra = (word >>> 18) & 0xf;
    const rb = (word >>> 14) & 0xf;
    const immU = word & 0x3fff;
    steps++;
    pc++;

    switch (op) {
      case MBIN2_OPCODES.NOP:
        break;
      case MBIN2_OPCODES.LOADK:
        regs[rd] = consts[immU] | 0;
        break;
      case MBIN2_OPCODES.LOADI:
        regs[rd] = signExtend14(immU) | 0;
        break;
      case MBIN2_OPCODES.MOV:
        regs[rd] = regs[ra] | 0;
        break;
      case MBIN2_OPCODES.ADD:
        regs[rd] = (regs[ra] + regs[rb]) | 0;
        break;
      case MBIN2_OPCODES.SUB:
        regs[rd] = (regs[ra] - regs[rb]) | 0;
        break;
      case MBIN2_OPCODES.MUL:
        regs[rd] = Math.imul(regs[ra], regs[rb]) | 0;
        break;
      case MBIN2_OPCODES.DIV:
        if (regs[rb] === 0) {
          trapped = true;
          halted = true;
          trapReason = `Runtime division by zero at pc=${pc - 1}`;
          pc = header.instrCount;
        } else {
          regs[rd] = (regs[ra] / regs[rb]) | 0;
        }
        break;
      case MBIN2_OPCODES.CMPEQ:
        regs[rd] = regs[ra] === regs[rb] ? 1 : 0;
        break;
      case MBIN2_OPCODES.CMPNE:
        regs[rd] = regs[ra] !== regs[rb] ? 1 : 0;
        break;
      case MBIN2_OPCODES.CMPLT:
        regs[rd] = regs[ra] < regs[rb] ? 1 : 0;
        break;
      case MBIN2_OPCODES.CMPLE:
        regs[rd] = regs[ra] <= regs[rb] ? 1 : 0;
        break;
      case MBIN2_OPCODES.CMPGT:
        regs[rd] = regs[ra] > regs[rb] ? 1 : 0;
        break;
      case MBIN2_OPCODES.CMPGE:
        regs[rd] = regs[ra] >= regs[rb] ? 1 : 0;
        break;
      case MBIN2_OPCODES.AND:
        regs[rd] = regs[ra] !== 0 && regs[rb] !== 0 ? 1 : 0;
        break;
      case MBIN2_OPCODES.OR:
        regs[rd] = regs[ra] !== 0 || regs[rb] !== 0 ? 1 : 0;
        break;
      case MBIN2_OPCODES.JMP:
        pc = immU;
        break;
      case MBIN2_OPCODES.JZ:
        if (regs[ra] === 0) pc = immU;
        break;
      case MBIN2_OPCODES.CALL_HOST: {
        const capName = CAP_BY_INDEX[immU];
        const bit = capName ? CAPABILITY_BITS[capName] : 0;
        if (!capName || (grantedMask & bit) === 0) {
          trapped = true;
          halted = true;
          trapReason = `Host capability "${capName ?? immU}" denied by sandbox policy`;
          pc = header.instrCount;
          break;
        }
        const a0 = regs[ra] | 0;
        const a1 = regs[rb] | 0;
        let res = 1;
        if (capName === 'audio') res = hostApi.onAudio?.(a0, a1) ?? 1;
        else if (capName === 'spawn') res = hostApi.onSpawn?.(a0, a1) ?? 1;
        else if (capName === 'hud') res = hostApi.onHud?.(a0, a1) ?? 1;
        else if (capName === 'camera') res = hostApi.onCamera?.(a0, a1) ?? 1;
        else if (capName === 'quest') res = hostApi.onQuest?.(a0, a1) ?? 1;
        else if (capName === 'particle') res = hostApi.onParticle?.(a0, a1) ?? 1;
        regs[rd] = res | 0;
        if (hostCalls.length < 64) {
          hostCalls.push({ capability: capName, arg0: a0, arg1: a1, result: res | 0 });
        }
        break;
      }
      case MBIN2_OPCODES.EMIT:
        if (emittedEvents.length < 64) {
          emittedEvents.push({ eventId: immU, payload: regs[ra] | 0 });
        }
        hostApi.onEmitEvent?.(immU, regs[ra] | 0);
        break;
      case MBIN2_OPCODES.RET:
      case MBIN2_OPCODES.HALT:
        halted = true;
        pc = header.instrCount;
        break;
      default:
        trapped = true;
        halted = true;
        trapReason = `Unsupported opcode ${op}`;
        pc = header.instrCount;
        break;
    }
  }

  if (!halted && steps >= maxSteps) {
    trapped = true;
    trapReason = `Execution gas limit (${maxSteps}) reached`;
  }

  return {
    verified: true,
    halted,
    trapped,
    trapReason,
    steps,
    returnValue: regs[15] | 0,
    registers: Array.from(regs.slice(0, 4)),
    hostCalls,
    emittedEvents,
  };
}

/**
 * Lowers a Mungil game blueprint into bounded Typed Mungil source and compiles it to verified MBIN2 v2.
 */
export function compileBlueprintToMbin2(blueprint: GeneratedGameBlueprintSpec): Mbin2CompileResult {
  const speedQ8 = Math.max(64, Math.min(512, Math.round((blueprint.speedMul || 1) * 256)));
  const gravQ8 = Math.max(0, Math.min(512, Math.round((blueprint.gravityMul ?? 1) * 256)));
  const targetShards = Math.max(1, Math.min(8, blueprint.levelQuests?.length ? 2 : 2));
  const srcLines = [
    `# Auto-lowered Typed Mungil slice module for ${blueprint.title.replace(/[\r\n#]+/g, ' ')}`,
    'cap audio',
    'cap spawn',
    'cap hud',
    'cap quest',
    'cap particle',
    `let speed_q8: int = ${speedQ8}`,
    `let grav_q8: int = ${gravQ8}`,
    `let shard_goal: int = ${targetShards}`,
    'let active_ok: bool = speed_q8 >= 64',
    'if (active_ok) {',
    '  call host.hud(1, shard_goal)',
    '  call host.spawn(1, speed_q8)',
    '  call host.audio(1, 220)',
    '  call host.particle(1, 8)',
    '  emit 101, shard_goal',
    '} else {',
    '  call host.quest(0, 0)',
    '}',
    'return speed_q8',
  ];
  return compileTypedMungilToMbin2(srcLines.join('\n'));
}
