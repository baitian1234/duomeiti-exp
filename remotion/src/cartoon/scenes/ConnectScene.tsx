import React from 'react';
import {
  Arrow,
  Bench,
  C,
  Cart,
  Lab,
  Label,
  Mass,
  Pulley,
  Rope,
  Scientist,
  Track,
} from '../Artwork';
import { arrive, ease, lerp } from '../motion';
import { Camera, Check, Hand, Hint } from './shared';

export const ConnectScene: React.FC<{ t: number }> = ({ t }) => {
  const align = ease(t, 9.45, 10.8),
    pulleyY = lerp(545, 490, align);
  const dy = pulleyY - 490,
    hangerY = 590 + dy - (Math.hypot(760, dy) - 760);
  const ring = arrive(t, 0.5);
  return (
    <>
      <Lab t={t + 14} />
      <Camera zoom={1.05} cx={950} cy={570}>
        <Bench />
        <Scientist t={t + 14} arm={-14 + Math.sin(t * 2.5) * 7} />
        <Track />
        <Cart x={650} t={t + 14} />
        <g opacity={ease(t, 6.6, 7.1)}>
          <Pulley y={pulleyY} rotation={align * 35} />
        </g>
        <Rope cartX={650} hangerY={hangerY} pulleyY={pulleyY} progress={ease(t, 1, 8.6)} />
        <g opacity={ease(t, 5.4, 5.8)}>
          <Mass x={1490} y={hangerY} />
        </g>
        <g transform={`translate(680 439) scale(${ring})`}>
          <ellipse
            rx="16"
            ry="23"
            fill="none"
            stroke={C.gold}
            strokeWidth="9"
            transform="rotate(20)"
          />
          <ellipse
            rx="16"
            ry="23"
            fill="none"
            stroke={C.ink}
            strokeWidth="2"
            transform="rotate(20)"
          />
        </g>
        <g opacity={1 - ease(t, 4.2, 4.7)}>
          <Hand
            x={lerp(760, 685, ease(t, 0.5, 1.7))}
            y={lerp(280, 407, ease(t, 0.5, 1.7))}
            angle={-15}
          />
          <Hint x={925} y={367} t={t} start={1.1}>
            橡皮圈固定
          </Hint>
        </g>
        <g opacity={ease(t, 5.2, 5.6) * (1 - ease(t, 7, 7.4))}>
          <Hand x={1495} y={hangerY - 25} angle={15} />
        </g>
        <g opacity={ease(t, 9.4, 9.8) * (1 - ease(t, 11.2, 11.5))}>
          <Arrow x={1630} y={609} dx={0} dy={-113} color={C.blue} />
          <Label x={1685} y={480} size={28}>
            调高
          </Label>
        </g>
        <g opacity={ease(t, 10.9, 11.25)}>
          <path
            d="M715 460H1410M715 624H1410"
            stroke={C.deep}
            strokeWidth="3"
            strokeDasharray="13 10"
          />
          <path
            d="M982 460l13-10m-13 10l13 10M982 624l13-10m-13 10l13 10"
            stroke={C.deep}
            strokeWidth="4"
            fill="none"
          />
          <Hint x={1080} y={374} t={t} start={10.9}>
            细线与轨道平行
          </Hint>
          <Check x={1325} y={365} p={arrive(t, 10.9)} />
        </g>
      </Camera>
    </>
  );
};
