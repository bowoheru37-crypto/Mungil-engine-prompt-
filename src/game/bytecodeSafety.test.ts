import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileBytecode,
  MAX_BYTECODE_SOURCE_CHARS,
  MAX_VM_LOGS,
  MAX_VM_STEPS,
  OPCODES,
  runBytecodeVm,
} from '../engine/bytecode.ts';

test('bytecode compiler rejects wrapped, fractional and malformed operands', () => {
  const compiled = compileBytecode('SET -1\nADD 1.5\nPLAY 1extra\nEND');
  assert.equal(compiled.errors.length, 3);
  assert.equal(compiled.instructions.length, 1);
  assert.equal((compiled.instructions[0] >>> 10) & 0x3f, OPCODES.END);
});

test('bytecode compiler bounds source size and validates jump targets', () => {
  const oversized = compileBytecode('SAY 1\n'.repeat(MAX_BYTECODE_SOURCE_CHARS));
  assert.ok(oversized.errors.some((error) => error.includes('exceeds')));
  const invalidJump = compileBytecode('JMP 1023\nEND');
  assert.ok(invalidJump.errors.some((error) => error.includes('jump target')));
});

test('VM enforces step and log budgets and safely halts on invalid jumps', () => {
  const loop = Int16Array.of((OPCODES.JMP << 10) | 0);
  const bounded = runBytecodeVm(loop, Number.MAX_SAFE_INTEGER);
  assert.equal(bounded.steps, MAX_VM_STEPS);
  assert.equal(bounded.halted, false);
  assert.match(bounded.error ?? '', /Step limit/);

  const logProgram = Int16Array.from([
    ...Array.from({ length: 100 }, () => (OPCODES.SAY << 10) | 1),
    (OPCODES.END << 10) | 0,
  ]);
  const logged = runBytecodeVm(logProgram, 200);
  assert.equal(logged.logs.length, MAX_VM_LOGS);
  assert.equal(logged.halted, true);

  const invalidJump = runBytecodeVm(Int16Array.of((OPCODES.JMP << 10) | 1023));
  assert.equal(invalidJump.halted, true);
  assert.match(invalidJump.error ?? '', /Invalid JMP target/);
});

test('valid bytecode remains deterministic', () => {
  const compiled = compileBytecode('SET 2\nADD 3\nSAY 7\nEND');
  assert.equal(compiled.errors.length, 0);
  const result = runBytecodeVm(compiled.instructions);
  assert.equal(result.halted, true);
  assert.equal(result.registers[0], 5);
  assert.equal(result.logs.length, 3);
});
