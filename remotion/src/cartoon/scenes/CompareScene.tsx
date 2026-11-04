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
import { arrive, comparisonState, ease, lerp } from '../motion';
import { Camera, Check, Hint } from './shared';

export const CompareScene: React.FC<{ t: number }> = ({ t }) => {
  const { first, heavy, transfer, inTransit, travel, resetting, cartCount, hangerCount } =
    comparisonState(t);
  const graph = ease(t, 8.15, 8.8),
    finish = ease(t, 12.1, 12.7);
  return (
    <>
      <Lab t={t + 76} hideClock />
      <Camera zoom={1 + 0.025 * Math.sin(t * 0.4)} cy={550}>
        <Bench />
        <Scientist
          t={t + 76}
          arm={finish ? -25 + Math.sin(t * 6) * 19 : 12 + Math.sin(t * 3) * 7}
          happy
        />
        <g opacity={1 - graph}>
          <Track />
          <Cart
            x={650 + travel}
            t={t + 76}
            load={cartCount}
            wheel={((travel / 32) * 180) / Math.PI}
          />
          <Pulley rotation={((travel / 50) * 180) / Math.PI} />
          <Rope cartX={650 + travel} hangerY={590 + travel} />
          <Mass x={1490} y={590 + travel} count={hangerCount} />
          <Label x={980} y={150} size={46}>
            {first ? '作用力 F 不变' : '总质量 M 不变'}
          </Label>
          <Arrow
            x={1050}
            y={403}
            dx={first ? 160 : lerp(90, 205, transfer)}
            label={first ? 'F' : 'F ↑'}
          />
          <Hint x={650 + travel} y={412} t={t} start={0.1} color={C.deep}>
            {first ? (heavy ? '质量增加' : '改变质量') : '转移砝码'}
          </Hint>
          {resetting && (
            <Label x={1080} y={570} size={29} color={C.blue}>
              ↶ 回位，准备下一次
            </Label>
          )}
          {inTransit &&
            [0, 1].map((i) => (
              <g
                key={i}
                transform={`translate(${lerp(i === 0 ? 688 : 614, 1490, transfer)} ${lerp(i === 0 ? 464 : 439, 660 - i * 23, transfer) - Math.sin(transfer * Math.PI) * 270})`}
              >
                <rect
                  x="-30"
                  y="-12"
                  width="60"
                  height="24"
                  rx="7"
                  fill={C.gold}
                  stroke={C.ink}
                  strokeWidth="4"
                />
                <path d="M-18-2h32" stroke="#fff0ab" strokeWidth="4" />
              </g>
            ))}
          {!first && (
            <Label x={1035} y={795} size={27}>
              从滑车移到挂钩，砝码总数不变
            </Label>
          )}
        </g>
        <g opacity={graph}>
          <Computer x={650} y={260} scale={1 - finish * 0.12}>
            <Plot
              kind={t < 10.5 ? 'inverse' : 'force'}
              p={t < 10.5 ? ease(t, 8.4, 9.5) : ease(t, 10.5, 11.5)}
            />
          </Computer>
          <Label x={1000} y={199} size={47}>
            {t < 10.5 ? '固定 F：1/a 与 M' : '固定 M：a 与 m₂'}
          </Label>
          <g transform="translate(779 835)">
            {[0, 1, 2, 3, 4].map((i) => (
              <Check key={i} x={i * 78} y={0} p={arrive(t, 8.1 + i * 0.17, 0.35)} />
            ))}
          </g>
          <Label x={972} y={900} size={28}>
            两组实验，各测五次
          </Label>
        </g>
        <g opacity={finish}>
          <Cart x={508} y={774} scale={0.63} t={t + 76} />
          <Spark x={530} y={617} scale={0.75} />
          <Spark x={1396} y={500} scale={0.5} />
          <path
            d="M610 111q340-37 740 6"
            stroke={C.coral}
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
          />
          <Label x={983} y={94} size={54}>
            牛顿第二定律
          </Label>
        </g>
      </Camera>
    </>
  );
};
