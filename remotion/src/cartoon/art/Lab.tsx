import React from 'react';
import { C, outline } from './primitives';

export const Lab: React.FC<{ t: number; hideClock?: boolean }> = ({ t, hideClock = false }) => (
  <g>
    <defs>
      <linearGradient id="lab-wall" x2="0" y2="1">
        <stop stopColor="#fff5df" />
        <stop offset="1" stopColor="#f6dec3" />
      </linearGradient>
      <linearGradient id="lab-window" x2="0" y2="1">
        <stop stopColor="#9edbdc" />
        <stop offset="1" stopColor="#d7eee4" />
      </linearGradient>
    </defs>
    <rect width="1920" height="1080" fill="url(#lab-wall)" />
    <path d="M0 825Q800 760 1920 825V1080H0Z" fill="#cfe3d6" />
    <path d="M0 827Q850 765 1920 827" fill="none" stroke="#adc8bd" strokeWidth="6" />
    <g opacity=".5">
      <path
        d="M120 1040L500 819M650 1080L850 807M1330 1080L1280 810M1870 1050L1640 820"
        stroke="#abc4b7"
        strokeWidth="3"
      />
    </g>
    <rect x="1378" y="145" width="352" height="290" rx="58" fill="#e4bf94" {...outline} />
    <rect x="1398" y="163" width="312" height="254" rx="43" fill="url(#lab-window)" />
    <circle cx="1655" cy="213" r="35" fill="#ffdf87" />
    <g transform={`translate(${Math.sin(t / 7) * 12},0)`} fill="#ffffffb3">
      <path d="M1430 254q-13-37 25-37 6-38 44-21 30-9 43 24 39-4 41 34Z" />
      <path d="M1540 346q0-27 28-27 17-28 45-9 36-4 38 37Z" />
    </g>
    <path d="M1554 166V416M1401 292H1705" stroke="#e4bf94" strokeWidth="12" />
    <g transform="translate(410 204)">
      <path d="M-135 92H240" stroke={C.ink} strokeWidth="10" strokeLinecap="round" />
      <path d="M-107 95v28M208 95v28" stroke={C.wood} strokeWidth="15" />
      <rect x="-105" y="-11" width="34" height="99" rx="6" fill={C.coral} {...outline} />
      <rect x="-67" y="3" width="43" height="85" rx="6" fill={C.blue} {...outline} />
      <path d="M-97 11h16M-59 27h24" stroke={C.cream} strokeWidth="5" />
      <path d="M50-2v38L15 79q-4 11 14 11h89q18-1 10-14L90 35V-2Z" fill="#dbf5ee" {...outline} />
      <path d="M39 56l-21 28h107l-23-28Z" fill={C.teal} />
      <path d="M46-5h49" stroke={C.ink} strokeWidth="7" />
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          cx={55 + i * 15}
          cy={73 - ((t * 14 + i * 18) % 36)}
          r={4 + (i % 2)}
          fill="white"
          opacity=".7"
        />
      ))}
      <path d="M167 90l-9-59h54l-10 59Z" fill={C.gold} {...outline} />
      <path
        d="M184 36V-19M184 13q-30-5-31-32 30 0 31 32M185-4q26-2 30-28-26-4-30 28"
        fill={C.teal}
        stroke={C.deep}
        strokeWidth="5"
      />
    </g>
    {!hideClock && (
      <g transform="translate(1120 162)">
        <circle r="61" fill={C.white} stroke={C.ink} strokeWidth="6" />
        <circle r="47" fill="none" stroke="#d7d6bf" strokeWidth="3" />
        {[0, 90, 180, 270].map((a) => (
          <path key={a} d="M0-47v8" transform={`rotate(${a})`} stroke={C.ink} strokeWidth="5" />
        ))}
        <path
          d="M0 0L-18-22M0 0L28-10"
          fill="none"
          stroke={C.ink}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle r="5" fill={C.coral} />
      </g>
    )}
    <g opacity=".4" stroke="#dbbc91" strokeWidth="4">
      <path d="M100 360h74M1820 520h70M112 740h92M785 153h112" />
    </g>
    <ellipse cx="1000" cy="878" rx="760" ry="46" fill="#71938b" opacity=".12" />
  </g>
);

export const Bench: React.FC<{ wide?: boolean }> = ({ wide = false }) => (
  <g {...outline}>
    <path d={`M292 757H${wide ? 1632 : 1415}l65 51H242Z`} fill="#f3cda2" />
    <path d={`M242 808H${wide ? 1697 : 1480}v53H242Z`} fill="#dba477" />
    <path d={`M333 862h53v150h-53M${wide ? 1550 : 1333} 862h53v150h-53`} fill="#c68b68" />
    <path d={`M270 824H${wide ? 1650 : 1433}`} stroke="#f7dfbb" strokeWidth="7" />
  </g>
);
