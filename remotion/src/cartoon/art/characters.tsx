import React from 'react';
import { C, outline } from './primitives';

export const Scientist: React.FC<{
  x?: number;
  y?: number;
  scale?: number;
  t: number;
  arm?: number;
  look?: number;
  happy?: boolean;
  tool?: boolean;
}> = ({ x = 190, y = 890, scale = 1, t, arm = 0, look = 0.8, happy = false, tool = false }) => {
  const blink = t % 4.7 > 4.54 ? 0.08 : 1;
  const bob = Math.sin(t * 2.4) * 2.5;
  return (
    <g transform={`translate(${x} ${y + bob}) scale(${scale})`} {...outline}>
      <ellipse cy="10" rx="100" ry="17" fill="#819e91" stroke="none" opacity=".2" />
      <path d="M-60-95l-3 69h48l13-69M16-95l9 69h49l-6-69" fill={C.blue} />
      <path d="M-66-29q-28 4-32 24h82v-24M23-29v24h86q-3-24-44-24" fill={C.ink} />
      <path d="M-61-230q-42 12-52 83l34 11 35-57M-109-150q-10 35 19 40 30-11 9-34" fill={C.white} />
      <path d="M-76-226Q0-258 78-224L89-76q-88 33-179-1Z" fill="#e9fff4" />
      <path d="M-29-240L0-172l34-69M0-170v101" fill={C.teal} />
      <path
        d="M-29-237l-23 56 30 21M34-237l23 56-30 21"
        fill="none"
        stroke="#6ba9a4"
        strokeWidth="5"
      />
      <path d="M35-151h30v39H35Z" fill="#bce8dc" strokeWidth="4" />
      <path d="M47-164v29" stroke={C.coral} strokeWidth="7" />
      <g transform={`rotate(${arm},66,-215)`}>
        <path d="M61-234q67-2 89 72l-37 13q-18-47-61-42" fill="#e9fff4" />
        <path d="M112-160q-4 36 26 32 29-8 18-33l-10-17q-17-12-23 11" fill={C.gold} />
        {tool && (
          <g transform="translate(146,-168) rotate(-20)">
            <path d="M0 10v-66" stroke={C.blue} strokeWidth="18" />
            <path d="M-17-72q-13 27 15 34 27-5 18-32L7-56-2-61Z" fill={C.blue} strokeWidth="4" />
          </g>
        )}
      </g>
      <path d="M-21-249v-25h44v25q-18 23-44 0" fill="#ebaa7b" />
      <circle cy="-318" r="67" fill="#ffd3a0" />
      <circle cx="-65" cy="-312" r="14" fill="#ffd3a0" />
      <circle cx="65" cy="-312" r="14" fill="#ffd3a0" />
      <path
        d="M-62-339q-27-24-6-48 18-17 43-8 16-30 45-11 28-15 45 13 32 9 15 41l-24-16q-48 22-83-2Z"
        fill={C.ink}
      />
      <g transform="translate(0 -321)" fill="#f7fff7" stroke={C.deep} strokeWidth="7">
        <rect x="-59" y="-17" width="51" height="43" rx="16" />
        <rect x="8" y="-17" width="51" height="43" rx="16" />
        <path d="M-8 0H8" />
      </g>
      {[-33, 33].map((v) => (
        <g key={v} transform={`translate(${v + look * 5} -316) scale(1 ${blink})`}>
          <ellipse rx="6" ry="10" fill={C.ink} stroke="none" />
          <circle cx="2" cy="-3" r="2" fill="white" stroke="none" />
        </g>
      ))}
      <path d="M-18-279q19 16 38-3" fill={happy ? C.coral : 'none'} strokeWidth="5" />
      <ellipse cx="-46" cy="-285" rx="12" ry="6" fill="#ec927c" opacity=".6" stroke="none" />
      <path d="M0-313l-7 19h12" stroke="#d49570" fill="none" strokeWidth="4" />
    </g>
  );
};

export const Cart: React.FC<{
  x: number;
  y?: number;
  scale?: number;
  t: number;
  wheel?: number;
  load?: number;
  expression?: 'happy' | 'focused';
  opacity?: number;
}> = ({ x, y = 608, scale = 1, t, wheel = 0, load = 0, expression = 'happy', opacity = 1 }) => {
  const blink = t % 4.1 > 3.96 ? 0.12 : 1;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} opacity={opacity} {...outline}>
      <ellipse cx="0" cy="34" rx="155" ry="16" fill="#254355" opacity=".12" stroke="none" />
      <path d="M-143-102l28-28H102l40 28v82H-143Z" fill={C.teal} />
      <path d="M-115-130H102l40 28H-143Z" fill="#a0e2cf" />
      <path d="M105-97h37v78h-37Z" fill={C.deep} stroke="none" />
      <path d="M-151-19h300v20h-300Z" fill={C.gold} />
      <path d="M-110-95h42" stroke="#b2ecdc" strokeWidth="9" />
      <path d="M30-132v-34" stroke={C.ink} strokeWidth="10" />
      <circle cx="30" cy="-168" r="8" fill={C.gold} strokeWidth="4" />
      {[-91, 91].map((v) => (
        <g key={v} transform={`translate(${v},4) rotate(${wheel})`}>
          <circle r="32" fill={C.ink} />
          <circle r="20" fill="#dcece1" strokeWidth="4" />
          {[0, 90, 180, 270].map((a) => (
            <path key={a} d="M0 0v-17" transform={`rotate(${a})`} stroke={C.blue} strokeWidth="4" />
          ))}
          <circle r="6" fill={C.coral} stroke="none" />
        </g>
      ))}
      {[-39, 33].map((v) => (
        <g key={v} transform={`translate(${v},-73) scale(1 ${blink})`}>
          <ellipse rx="19" ry="25" fill={C.white} strokeWidth="4" />
          <ellipse
            cx={expression === 'focused' ? 6 : 3}
            cy="2"
            rx="7"
            ry="12"
            fill={C.ink}
            stroke="none"
          />
          <circle cx="6" cy="-4" r="3" fill="white" stroke="none" />
        </g>
      ))}
      <path
        d={expression === 'focused' ? 'M-13-40q17-3 29 0' : 'M-18-39q19 17 37-3'}
        fill="none"
        strokeWidth="4"
      />
      {Array.from({ length: load }, (_, i) => (
        <g key={i}>
          <rect
            x={-69 + (i % 2) * 74}
            y={-156 - Math.floor(i / 2) * 25}
            width="66"
            height="24"
            rx="6"
            fill={C.gold}
            strokeWidth="4"
          />
          <path
            d={`M${-59 + (i % 2) * 74} ${-147 - Math.floor(i / 2) * 25}h43`}
            stroke="#fff1a6"
            strokeWidth="4"
          />
        </g>
      ))}
    </g>
  );
};
