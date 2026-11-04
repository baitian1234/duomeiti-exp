import React from 'react';
import { Bench, C, Computer, Lab, Label, Plot, Scientist } from '../Artwork';
import { arrive, ease, lerp } from '../motion';
import { Camera, Check, Hint } from './shared';

const InterfaceBox: React.FC<{ t: number }> = ({ t }) => (
  <g transform="translate(747 721)" stroke={C.ink} strokeWidth="6" strokeLinejoin="round">
    <path d="M-131-95l32-37H130l31 37v128H-131Z" fill={C.gold} />
    <path d="M-100-132H130l31 37H-131Z" fill="#ffe3a3" />
    <rect x="-103" y="-73" width="230" height="77" rx="13" fill={C.cream} />
    {[-59, 11, 81].map((x, i) => (
      <g key={x}>
        <circle cx={x} cy="-34" r="20" fill={C.ink} />
        <circle cx={x} cy="-34" r="10" fill={t > i + 1 ? C.teal : C.blue} />
      </g>
    ))}
    <Label x={12} y={26} size={20}>
      SW750
    </Label>
  </g>
);

const SetupScreen: React.FC<{ t: number }> = ({ t }) => (
  <g>
    <rect width="650" height="348" rx="18" fill="#edf8ef" />
    <rect width="650" height="52" rx="15" fill="#c8e5df" />
    <Label x={24} y={35} size={25} anchor="start">
      Data Studio · 示意
    </Label>
    {['智能滑轮', '速度通道'].map((text, i) => (
      <g key={text} transform={`translate(60 ${105 + i * 99})`}>
        <rect width="42" height="42" rx="9" fill="white" stroke={C.ink} strokeWidth="4" />
        <Label x={73} y={34} size={36} anchor="start">
          {text}
        </Label>
        {t > (i === 0 ? 6.1 : 7.8) && (
          <path
            d="M8 20l10 10 19-24"
            stroke={C.teal}
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
          />
        )}
      </g>
    ))}
    <g
      transform={`translate(${lerp(490, 85, ease(t, 5.4, 6))},${t < 7 ? lerp(290, 130, ease(t, 5.4, 6)) : lerp(130, 228, ease(t, 7.1, 7.7))})`}
    >
      <path d="M0 0l9 37 10-11 17-3Z" fill={C.coral} stroke={C.ink} strokeWidth="3" />
    </g>
  </g>
);

export const SetupScene: React.FC<{ t: number }> = ({ t }) => {
  const cable = ease(t, 0.4, 2.6),
    focus = ease(t, 4.8, 6.1),
    graph = ease(t, 9.1, 9.6);
  return (
    <>
      <Lab t={t + 44} />
      <Camera zoom={1 + 0.16 * focus} cx={1260} cy={470}>
        <Bench wide />
        <Scientist t={t + 44} arm={-35 + Math.sin(t * 2) * 8} />
        <g transform="translate(464 647)" stroke={C.ink} strokeWidth="6">
          <path d="M-63 110V-70H67v180H30V-31H-28v141Z" fill={C.teal} />
          <path d="M-20 0H25" stroke={C.coral} strokeWidth="4" strokeDasharray="7 5" />
          <circle cx="-46" cy="-47" r="8" fill={C.gold} />
        </g>
        <InterfaceBox t={t} />
        <path
          d="M500 739Q570 820 688 687M828 687Q976 850 1110 682"
          fill="none"
          stroke={C.ink}
          strokeWidth="14"
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset={1 - cable}
        />
        <path
          d="M500 739Q570 820 688 687M828 687Q976 850 1110 682"
          fill="none"
          stroke={C.coral}
          strokeWidth="7"
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray=".015 .07"
          strokeDashoffset={-t * 0.16}
          opacity={cable}
        />
        <Computer x={1105} y={378} scale={0.78}>
          {t < 9.5 ? <SetupScreen t={t} /> : <Plot p={0} />}
        </Computer>
        <g opacity={graph}>
          <circle cx="1584" cy="415" r="9" fill={C.teal} />
          <Hint x={1390} y={860} t={t} start={11.2}>
            准备开始测量
          </Hint>
          <Check x={1590} y={846} p={arrive(t, 11.2)} />
        </g>
        <Hint x={459} y={800} t={t} start={0.6}>
          光电门
        </Hint>
      </Camera>
    </>
  );
};
