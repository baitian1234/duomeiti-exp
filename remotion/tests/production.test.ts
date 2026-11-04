import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validateStoryboard } from '../src/schema';
import { validateProduction, captionAt } from '../src/production';

const fixture = () => {
  const board = validateStoryboard(
    JSON.parse(readFileSync(new URL('../src/sample.json', import.meta.url), 'utf8')),
  );
  const production = {
    credit: 'NYCU OCW',
    license: 'CC BY-NC-SA 3.0',
    source_url: 'https://ocw.nycu.edu.tw/',
    scenes: board.scenes.map((scene) => ({
      scene_id: scene.id,
      title: '实验步骤',
      eyebrow: '01 / 实验',
      notes: ['调平轨道'],
      diagram: 'none',
      shots: [
        {
          asset_id: scene.primary_asset_id,
          start_frame: 0,
          duration_frames: scene.duration_frames,
          source_offset_frames: 0,
          label: '原片画面',
        },
      ],
      captions: [
        { start_frame: 0, end_frame: 90, text: '先把轨道调平。' },
        { start_frame: 90, end_frame: 180, text: '然后安装滑轮。' },
      ],
    })),
  };
  return { board, production };
};

test('captions switch at their actual boundaries and disappear during pauses', () => {
  const { board, production } = fixture();
  const edit = validateProduction(production, board);
  assert.equal(captionAt(edit.scenes[0], 89)?.text, '先把轨道调平。');
  assert.equal(captionAt(edit.scenes[0], 90)?.text, '然后安装滑轮。');
  assert.equal(captionAt(edit.scenes[0], 180), undefined);
});

test('invalid references and uncovered scene frames cannot enter a render', () => {
  const { board, production } = fixture();
  production.scenes[0].shots[0].asset_id = 'invented';
  assert.throws(() => validateProduction(production, board), /素材/);
  const second = fixture();
  second.production.scenes[0].shots[0].duration_frames -= 1;
  assert.throws(() => validateProduction(second.production, second.board), /覆盖/);
});

test('caption overlap, out-of-range timing and duplicate scenes fail explicitly', () => {
  const first = fixture();
  first.production.scenes[0].captions[1].start_frame = 89;
  assert.throws(() => validateProduction(first.production, first.board), /字幕/);
  const second = fixture();
  second.production.scenes[0].captions[1].end_frame = 9999;
  assert.throws(() => validateProduction(second.production, second.board), /字幕/);
  const third = fixture();
  third.production.scenes[1].scene_id = third.production.scenes[0].scene_id;
  assert.throws(() => validateProduction(third.production, third.board), /分镜/);
});

test('video shots cannot read past the available source frames', () => {
  const { board, production } = fixture();
  const asset = board.assets.find((a) => a.id === production.scenes[0].shots[0].asset_id)!;
  asset.type = 'video';
  asset.duration_s = 2;
  assert.throws(() => validateProduction(production, board), /时长/);
});
