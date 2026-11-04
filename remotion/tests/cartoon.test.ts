import assert from 'node:assert/strict';
import test from 'node:test';
import {
  releaseMotion,
  ropeLength,
  transferWeights,
  validateCartoonTiming,
  comparisonState,
  plotPoints,
} from '../src/cartoon/motion';

test('the released cart accelerates, stops at its bumper and moves the hanger equally', () => {
  const a = releaseMotion(2.4),
    b = releaseMotion(3),
    c = releaseMotion(3.6);
  assert.ok(b.cartTravel - a.cartTravel < c.cartTravel - b.cartTravel);
  assert.equal(c.cartTravel, c.hangerTravel);
  assert.equal(releaseMotion(0).cartTravel, 0);
  assert.equal(releaseMotion(20).cartTravel, 220);
  assert.equal(releaseMotion(20).wheelRotation, ((220 / 32) * 180) / Math.PI);
});

test('the taut rope keeps its length throughout acceleration', () => {
  const expected = ropeLength(650, 590);
  for (const t of [0, 2, 2.8, 3.5, 5]) {
    const state = releaseMotion(t);
    assert.ok(
      Math.abs(ropeLength(650 + state.cartTravel, 590 + state.hangerTravel) - expected) < 1e-8,
    );
  }
});

test('changing the driving weight at fixed total mass transfers rather than creates weights', () => {
  assert.deepEqual(transferWeights(1), { cart: 3, hanger: 1 });
  assert.deepEqual(transferWeights(3), { cart: 1, hanger: 3 });
  assert.throws(() => transferWeights(5));
});

test('the animation accepts the audited 90-second sequence and rejects shifted narration timing', () => {
  const scenes = [420, 420, 480, 420, 540, 420].map((duration_frames, i, durations) => ({
    id: `chapter_${String(i + 1).padStart(2, '0')}`,
    duration_frames,
    start_frame: durations.slice(0, i).reduce((a, b) => a + b, 0),
  }));
  assert.equal(validateCartoonTiming(scenes, 30), 2700);
  scenes[3].start_frame += 1;
  assert.throws(() => validateCartoonTiming(scenes, 30), /时间/);
});

test('comparison trials return continuously to the start instead of teleporting', () => {
  for (const t of [1.65, 2.05, 4.1, 4.45, 4.8, 5.75, 6.05, 6.8, 6.9, 8.05]) {
    assert.ok(
      Math.abs(comparisonState(t - 1e-7).travel - comparisonState(t + 1e-7).travel) < 0.001,
    );
  }
  assert.equal(comparisonState(1.8).resetting, true);
  assert.equal(comparisonState(2.05).travel, 0);
  for (const t of [4.5, 5, 6.2, 6.7, 7, 8]) {
    const s = comparisonState(t);
    assert.equal(s.cartCount + s.hangerCount + (s.inTransit ? 2 : 0), 4);
  }
});

test('each control experiment displays five illustrative trials while velocity is sampled densely', () => {
  assert.equal(plotPoints('inverse').length, 5);
  assert.equal(plotPoints('force').length, 5);
  assert.equal(plotPoints('velocity').length, 11);
  assert.deepEqual(plotPoints('force')[0], { x: 73, y: 253 });
  assert.deepEqual(plotPoints('force')[4], { x: 503, y: 73 });
});
