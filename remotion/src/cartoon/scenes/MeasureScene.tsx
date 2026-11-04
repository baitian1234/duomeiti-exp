import React from 'react';
import {
  Arrow,
  Bench,
  C,
  Cart,
  Computer,
  Lab,
  Label,
  Mass,
  Plot,
  Pulley,
  Rope,
  Scientist,
  Spark,
  Track,
} from '../Artwork';
import { clamp, ease, lerp, releaseMotion } from '../motion';
import { Camera, Hand, Hint } from './shared';

export const MeasureScene: React.FC<{ t: number }> = ({ t }) => {
  const m = releaseMotion(t),
    focus = ease(t, 7.6, 9.2);
  const zoom = 1 + 0.06 * ease(t, 1.8, 4.4) + 0.06 * focus;
  return (
    <>
      <Lab t={t + 58} />
      <Camera zoom={zoom} cx={960} cy={550}>
        <Bench />
        <g opacity={1 - focus}>
          <path
            d="M1276 420V755m-47 0h94"
            fill="none"
            stroke="#7495a2"
            strokeWidth="16"
            strokeLinecap="round"
          />
        </g>
        <Scientist
          x={lerp(190, 365, focus)}
          y={890}
          t={t + 58}
          arm={t < 7 ? -22 : 26 + Math.sin(t * 2) * 4}
          happy={t > 4.5}
        />
        <g opacity={1 - focus}>
          <Track bumper />
          <Cart
            x={650 + m.cartTravel}
            t={t + 58}
            wheel={m.wheelRotation}
            expression={t > 1.8 && t < 4.5 ? 'focused' : 'happy'}
          />
          <Pulley rotation={m.pulleyRotation} />
          <Rope cartX={650 + m.cartTravel} hangerY={590 + m.hangerTravel} />
          <Mass x={1490} y={590 + m.hangerTravel} />
          <g opacity={1 - ease(t, 1.75, 2.2)}>
            <Hand x={679} y={412 - ease(t, 1.75, 2.2) * 170} angle={-7} />
          </g>
          {t > 1.8 && t < 4.5 && (
            <g opacity={0.8}>
              {[0, 1, 2].map((i) => (
                <path
                  key={i}
                  d={`M${430 + m.cartTravel - i * 17} ${510 + i * 26}h${55 + i * 14}`}
                  stroke={C.blue}
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              ))}
              <Arrow
                x={810 + m.cartTravel * 0.25}
                y={399}
                dx={85 + m.cartTravel * 0.25}
                label="v ↑"
              />
            </g>
          )}
          <g opacity={ease(t, 4.45, 4.8)}>
            <Spark x={1034} y={526} scale={1 - ease(t, 4.65, 5.5)} />
            <Hint x={1090} y={380} t={t} start={4.6}>
              到达缓冲架
            </Hint>
          </g>
        </g>
        <Computer
          x={lerp(1120, 650, focus)}
          y={lerp(197, 236, focus)}
          scale={lerp(0.48, 1.12, focus)}
        >
          <Plot
            p={clamp((t - 1.8) / 2.7)}
            highlight={ease(t, 7.8, 9.25)}
            slope={ease(t, 12.3, 13.4)}
          />
          <g opacity={1 - focus}>
            <circle cx="585" cy="36" r="12" fill={t < 6 ? C.coral : C.blue} />
            <Label x={535} y={42} size={19} anchor="end">
              {t < 6 ? '采集中' : '停止'}
            </Label>
          </g>
        </Computer>
        <g opacity={ease(t, 9.5, 10) * (1 - ease(t, 12.2, 12.6))}>
          <Hint x={1012} y={828} t={t} start={9.5}>
            选取有效区间 · 线性拟合
          </Hint>
        </g>
        <g opacity={ease(t, 13.5, 14)}>
          <Label x={1012} y={831} size={40}>
            斜率告诉我们：加速度是多少
          </Label>
          <Spark x={1400} y={390} scale={0.6} />
        </g>
      </Camera>
    </>
  );
};
