import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error small shared Node helper is JavaScript
import { assertSafeOutput } from '../scripts/output-safety.mjs';

test('render cannot overwrite original, props, or packaged media even through a symlink', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'video-remake-safety-'));
  try {
    const media = path.join(root, 'public');
    mkdirSync(media);
    const source = path.join(root, 'source.mp4');
    writeFileSync(source, 'original');
    const props = path.join(root, 'props.json');
    writeFileSync(props, '{}');
    writeFileSync(path.join(media, 'clip.mp4'), 'clip');
    symlinkSync(source, path.join(root, 'alias.mp4'));
    const board = { sources: [{ path: source }], assets: [{ path: 'clip.mp4' }] };
    for (const output of [
      source,
      props,
      path.join(media, 'clip.mp4'),
      path.join(root, 'alias.mp4'),
    ]) {
      assert.throws(() => assertSafeOutput(output, props, media, board));
    }
    assert.doesNotThrow(() => assertSafeOutput(path.join(root, 'new.mp4'), props, media, board));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
