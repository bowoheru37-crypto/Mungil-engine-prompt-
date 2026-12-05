import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BYTECODE_MAX_INSTRUCTIONS, compileBytecode, runBytecodeVm } from '../engine/bytecode';

describe('Bytecode compiler & VM safety invariants', () => {
  it('flags out-of-bounds JMP targets and non-numeric operands', () => {
    const compiled = compileBytecode('SET 10\nJMP 99\nADD bad_arg\nEND');
    assert.ok(compiled.errors.some((e) => e.includes('JMP target 99 out of bounds')));
    assert.ok(compiled.errors.some((e) => e.includes('invalid integer operand')));
  });

  it('halts cleanly on out-of-bounds jump at runtime instead of infinite loop', () => {
    const compiled = compileBytecode('SET 5\nJMP 50\nADD 10\nEND');
    const res = runBytecodeVm(compiled.instructions, 64);
    assert.equal(res.halted, true);
    assert.equal(res.registers[0], 5);
    assert.ok(res.logs.some((l) => l.includes('HALT: JMP target 50 out of bounds')));
  });

  it('enforces maxSteps guard on tight backward loops', () => {
    const compiled = compileBytecode('SET 1\nADD 1\nJMP 1');
    const res = runBytecodeVm(compiled.instructions, 20);
    assert.equal(res.steps, 20);
    assert.equal(res.halted, false);
    assert.ok(res.registers[0] > 1);
  });

  it('enforces BYTECODE_MAX_INSTRUCTIONS cap safely', () => {
    const lines = Array.from({ length: BYTECODE_MAX_INSTRUCTIONS + 25 }, () => 'ADD 1').join('\n');
    const compiled = compileBytecode(lines);
    assert.equal(compiled.instructions.length, BYTECODE_MAX_INSTRUCTIONS);
    assert.ok(compiled.errors.some((e) => e.includes('instruction cap')));
  });
});
