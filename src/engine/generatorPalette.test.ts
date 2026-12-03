import assert from 'node:assert/strict';
import test from 'node:test';

import { getPromptPaletteTheme } from './generators';

test('palette themes match complete words and do not collide with substrings', () => {
  assert.equal(getPromptPaletteTheme('heroes of the astral realm'), null);
  assert.equal(getPromptPaletteTheme('rapid kunai movement'), null);
  assert.equal(getPromptPaletteTheme('an ice guardian'), 'ice');
  assert.equal(getPromptPaletteTheme('es'), null);
  assert.equal(getPromptPaletteTheme('api unggun'), 'fire');
  assert.equal(getPromptPaletteTheme('API-themed fire mage'), 'fire');
  assert.equal(getPromptPaletteTheme('emerald forest guardian'), 'forest');
  assert.equal(getPromptPaletteTheme('obsidian shadow knight'), 'void');
});

test('palette theme matching is case-insensitive and punctuation-aware', () => {
  assert.equal(getPromptPaletteTheme('CRIMSON-DRAGON'), 'fire');
  assert.equal(getPromptPaletteTheme('Frost/ice temple'), 'ice');
  assert.equal(getPromptPaletteTheme('HUTAN: guardian'), 'forest');
  assert.equal(getPromptPaletteTheme('void-bound'), 'void');
});
