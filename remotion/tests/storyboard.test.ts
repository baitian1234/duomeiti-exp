import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validateStoryboard, activeSceneAt, primaryAsset, narrationPages } from '../src/schema';

const sample = () =>
  JSON.parse(readFileSync(new URL('../src/sample.json', import.meta.url), 'utf8'));

test('valid source-backed storyboard preserves exact scene frame boundaries', () => {
  const board = validateStoryboard(sample());
  assert.equal(activeSceneAt(board, 0)?.id, 'scene_001');
  assert.equal(activeSceneAt(board, 179)?.id, 'scene_001');
  assert.equal(activeSceneAt(board, 180)?.id, 'scene_002');
  assert.equal(activeSceneAt(board, 360), undefined);
  assert.equal(primaryAsset(board, board.scenes[0]).type, 'image');
});

test('hallucinated and unsafe assets fail before rendering', () => {
  const board = sample();
  board.scenes[0].primary_asset_id = 'missing';
  assert.throws(() => validateStoryboard(board));
  const escaped = sample();
  escaped.assets[0].path = '../outside.jpg';
  assert.throws(() => validateStoryboard(escaped));
});

test('scene gaps and altered target durations cannot render silently', () => {
  const gap = sample();
  gap.scenes[1].start_frame += 1;
  assert.throws(() => validateStoryboard(gap));
  const wrong = sample();
  wrong.target_duration_s = 20;
  assert.throws(() => validateStoryboard(wrong));
});

test('long accepted narration is paginated without losing text or overflowing a page', () => {
  const narration = '这是完整的旁白内容。'.repeat(14);
  const pages = narrationPages(narration, 48);
  assert.equal(pages.join(''), narration);
  assert.ok(pages.length > 1);
  assert.ok(pages.every((page) => Array.from(page).length <= 48));
  assert.equal(pages[0], '这是完整的旁白内容。'.repeat(4));
});
