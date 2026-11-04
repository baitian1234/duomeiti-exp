import React from 'react';
import {
  Bench,
  C,
  Cart,
  Lab,
  Label,
  Level,
  Mass,
  Pulley,
  Rope,
  Scientist,
  Spark,
  Track,
} from '../Artwork';
import { arrive, ease } from '../motion';
import { Camera, Check, Hint } from './shared';

export const PrepareScene: React.FC<{ t: number }> = ({ t }) => {
  const leveling = ease(t, 7.65, 9.35),
    angle = 3.2 * ease(t, 7.4, 7.65) * (1 - leveling);
  const drop = arrive(t, 9.55, 0.65);
  const showCart = t < 7.4 ? 1 : t < 9.55 ? 0 : 1;
  return (
    <>
      <Lab t={t} />
      <Camera zoom={1 + ease(t, 7.2, 8) * 0.06} cx={930} cy={560}>
        <Bench />
        <Scientist
          t={t}
          arm={t < 4 ? -20 + Math.sin(t * 4) * 18 : 18 + Math.sin(t * 3) * 5}
          tool={t > 7 && t < 10}
          happy
        />
        <g transform={`rotate(${angle},900,640)`}>
          <Track />
          <Cart x={655} y={t < 7.4 ? 608 : 608 - (1 - drop) * 150} t={t} opacity={showCart} />
        </g>
        {t < 7.4 && (
          <>
            <Pulley />
            <Mass x={1490} y={590} />
            <Rope cartX={655} hangerY={590} />
          </>
        )}
        <g opacity={ease(t, 7.2, 7.7) * (1 - ease(t, 10.2, 10.6))}>
          <Level x={950} y={614} bubble={60 * (1 - leveling)} scale={0.68} />
          <path d="M950 585L1120 375" stroke={C.blue} strokeWidth="4" strokeDasharray="7 8" />
          <g transform={`translate(1120 334) scale(${arrive(t, 7.2, 0.6)})`}>
            <circle r="139" fill={C.white} stroke={C.ink} strokeWidth="7" />
            <Level x={0} y={-12} bubble={60 * (1 - leveling)} scale={0.72} />
            <Label x={0} y={79} size={30}>
              {leveling > 0.98 ? '气泡居中' : '观察气泡'}
            </Label>
          </g>
          <Check x={1290} y={345} p={arrive(t, 9.25)} />
        </g>
        <g opacity={ease(t, 10.55, 10.9)}>
          <Check x={960} y={480} p={arrive(t, 10.55)} />
          <Hint x={1110} y={493} t={t} start={10.55}>
            稳稳停住
          </Hint>
          <Spark x={500} y={470} scale={0.65 + Math.sin(t * 3) * 0.12} />
          <Spark x={780} y={410} scale={0.45} />
        </g>
        <g opacity={1 - ease(t, 4, 4.7)} transform={`translate(0,${-ease(t, 4, 4.7) * 50})`}>
          <Label x={780} y={135} size={68}>
            小车的牛顿实验
          </Label>
          <path
            d="M545 161q225 18 469-6"
            fill="none"
            stroke={C.coral}
            strokeWidth="10"
            strokeLinecap="round"
          />
        </g>
      </Camera>
    </>
  );
};
