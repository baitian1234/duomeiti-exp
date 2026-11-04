export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (t: number, start: number, end: number) => {
  const p = clamp((t - start) / (end - start));
  return p * p * (3 - 2 * p);
};
export const arrive = (t: number, start: number, duration = 0.7) => {
  const p = clamp((t - start) / duration);
  return p === 1 ? 1 : 1 - Math.exp(-7 * p) * Math.cos(9 * p);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function releaseMotion(t: number) {
  const elapsed = clamp((t - 1.8) / 2.7);
  const travel = 220 * elapsed * elapsed;
  return {
    cartTravel: travel,
    hangerTravel: travel,
    wheelRotation: ((travel / 32) * 180) / Math.PI,
    pulleyRotation: ((travel / 50) * 180) / Math.PI,
  };
}

// Anchor is 30 pixels right of the cart center; the rope runs over a quarter
// circle from the pulley top to its right edge. Equal end travel conserves length.
export function ropeLength(cartX: number, hangerY: number) {
  return 1440 - (cartX + 30) + (Math.PI * 50) / 2 + hangerY - 490;
}

export function transferWeights(hanger: number) {
  if (!Number.isInteger(hanger) || hanger < 0 || hanger > 4)
    throw new Error('砝码数必须在 0–4 之间');
  return { cart: 4 - hanger, hanger };
}

export function comparisonState(t: number) {
  let travel: number;
  if (t < 1.65) travel = 220 * clamp(t / 1.65) ** 2;
  else if (t < 2.05) travel = 220 * (1 - ease(t, 1.65, 2.05));
  else if (t < 4.1) travel = 140 * clamp((t - 2.05) / 2.05) ** 2;
  else if (t < 4.8) travel = 140 * (1 - ease(t, 4.1, 4.8));
  else if (t < 5.75) travel = 100 * clamp((t - 4.8) / 0.95) ** 2;
  else if (t < 6.05) travel = 100 * (1 - ease(t, 5.75, 6.05));
  else if (t < 6.9) travel = 0;
  else travel = 220 * clamp((t - 6.9) / 1.15) ** 2;
  const first = t < 4.45,
    heavy = t >= 2.05,
    transfer = ease(t, 6.05, 6.8);
  const inTransit = t >= 6.05 && t < 6.8;
  const fixed = transferWeights(t < 6.05 ? 1 : 3);
  return {
    travel,
    first,
    heavy,
    transfer,
    inTransit,
    resetting: (t >= 1.65 && t < 2.05) || (t >= 4.1 && t < 4.8) || (t >= 5.75 && t < 6.05),
    cartCount: first ? (heavy ? 3 : 1) : inTransit ? 1 : fixed.cart,
    hangerCount: first ? 2 : inTransit ? 1 : fixed.hanger,
  };
}

export type PlotKind = 'velocity' | 'inverse' | 'force';
export function plotPoints(kind: PlotKind) {
  const count = kind === 'velocity' ? 11 : 5;
  return Array.from({ length: count }, (_, i) => ({
    x: 73 + (430 * i) / (count - 1),
    y: 253 - (180 * i) / (count - 1),
  }));
}

export function validateCartoonTiming(
  scenes: { id: string; duration_frames: number; start_frame: number }[],
  fps: number,
) {
  const seconds = [14, 14, 16, 14, 18, 14];
  if (fps !== 30 || scenes.length !== 6)
    throw new Error('动画必须使用已审定的六章 / 30 fps 时间轴');
  let cursor = 0;
  scenes.forEach((s, i) => {
    if (
      s.id !== `chapter_${String(i + 1).padStart(2, '0')}` ||
      s.start_frame !== cursor ||
      s.duration_frames !== seconds[i] * fps
    )
      throw new Error('动画与旁白时间轴不一致');
    cursor += s.duration_frames;
  });
  return cursor;
}
