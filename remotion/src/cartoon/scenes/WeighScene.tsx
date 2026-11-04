import React from 'react';
import { Bench, C, Cart, Lab, Label, Mass, Scale, Scientist, Spark } from '../Artwork';
import { arrive, clamp, ease, lerp } from '../motion';
import { Camera, Hand, Hint } from './shared';

export const WeighScene: React.FC<{ t: number }> = ({ t }) => {
  const left = arrive(t, 0.4, 0.85),
    right = arrive(t, 2.2, 0.85),
    join = ease(t, 7.3, 9.3),
    eff = ease(t, 10.9, 11.8);
  return (
    <>
      <Lab t={t + 28} />
      <Camera zoom={1.02} cy={555}>
        <Bench />
        <Scientist t={t + 28} arm={-18 + Math.sin(t * 2) * 8} happy />
        <Scale
          x={680}
          y={690}
          reading={t > 0.9 ? 'm₁' : '0'}
          pressed={Math.sin(clamp((t - 0.9) / 0.5) * Math.PI) * 5}
        />
        <Scale
          x={1190}
          y={690}
          reading={t > 2.8 ? 'm₂' : '0'}
          pressed={Math.sin(clamp((t - 2.8) / 0.5) * Math.PI) * 5}
        />
        <Cart x={680} y={632 - (1 - left) * 190} scale={0.72} t={t + 28} load={2} />
        <Mass x={1190} y={570 - (1 - right) * 200} count={2} scale={0.8} />
        <g opacity={1 - ease(t, 1.2, 1.7)}>
          <Hand x={701} y={480 - (1 - left) * 190} scale={0.7} />
        </g>
        <g opacity={ease(t, 1.5, 1.9) * (1 - ease(t, 3, 3.5))}>
          <Hand x={1190} y={542 - (1 - right) * 200} scale={0.7} />
        </g>
        <Hint x={680} y={850} t={t} start={0.9}>
          滑车 + 车上砝码
        </Hint>
        <Hint x={1190} y={850} t={t} start={2.8}>
          挂钩 + 钩上砝码
        </Hint>
        <g opacity={ease(t, 7.3, 7.7)}>
          <Label x={545} y={375} size={64}>
            M =
          </Label>
          <Label x={lerp(680, 760, join)} y={lerp(625, 375, join)} color={C.deep} size={64}>
            m₁
          </Label>
          <Label x={875} y={375} size={54}>
            +
          </Label>
          <Label x={lerp(1190, 990, join)} y={lerp(625, 375, join)} color={C.coral} size={64}>
            m₂
          </Label>
        </g>
        <g opacity={eff} transform={`translate(0,${(1 - arrive(t, 10.9)) * 35})`}>
          <Label x={1100} y={375} size={54}>
            +
          </Label>
          <Label x={1263} y={375} size={61} color="#ad7425">
            m
            <tspan baselineShift="sub" fontSize="32">
              eff
            </tspan>
          </Label>
          <Label x={1260} y={436} size={31}>
            本实验：4.5 g
          </Label>
          <Spark x={1410} y={350} scale={0.75} />
          <Spark x={1137} y={433} scale={0.5} />
        </g>
      </Camera>
    </>
  );
};
