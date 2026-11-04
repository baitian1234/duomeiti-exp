import React from 'react';
import { C, outline, Label } from './primitives';
import { clamp, plotPoints } from '../motion';

export const Track: React.FC<{ bumper?: boolean }> = ({ bumper = false }) => (
  <g {...outline}>
    <path d="M345 640H1415l40 26H320Z" fill="#d5e6e2" />
    <path d="M320 666H1455v36H320Z" fill="#96b5bb" />
    <path d="M333 677H1442" stroke="#f5fbef" strokeWidth="6" />
    <path d="M465 704v68m-50 0h100M1255 704v68m-50 0h100" stroke={C.ink} strokeWidth="14" />
    <path d="M446 738h39M1236 738h39" stroke={C.coral} strokeWidth="18" />
    {Array.from({ length: 23 }, (_, i) => (
      <path
        key={i}
        d={`M${363 + i * 46} 692v${i % 5 === 0 ? -13 : -7}`}
        stroke="#55727b"
        strokeWidth="2"
      />
    ))}
    {bumper && (
      <g>
        <path d="M1040 640V554" stroke={C.blue} strokeWidth="17" />
        <path d="M1018 553h44v67h-44Z" fill={C.coral} />
        <path d="M1017 586h-17" stroke={C.ink} strokeWidth="11" />
      </g>
    )}
  </g>
);

export const Mass: React.FC<{
  x: number;
  y: number;
  count?: number;
  scale?: number;
  label?: string;
}> = ({ x, y, count = 2, scale = 1, label }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`} {...outline}>
    <path d="M0 0q-18-1-17 15 0 14 17 14v68" fill="none" strokeWidth="7" />
    <ellipse cy="99" rx="59" ry="14" fill="#d3963a" />
    {Array.from({ length: count }, (_, i) => (
      <g key={i} transform={`translate(0,${81 - i * 23})`}>
        <path d="M-51-8v16q50 25 102 0V-8" fill={C.gold} strokeWidth="4" />
        <ellipse cy="-8" rx="51" ry="14" fill="#ffe6a3" strokeWidth="4" />
        <path d="M-36 1h20" stroke="#fff7cf" strokeWidth="5" />
      </g>
    ))}
    {label && (
      <Label x={0} y={142} size={28}>
        {label}
      </Label>
    )}
  </g>
);

export const Pulley: React.FC<{ x?: number; y?: number; rotation?: number }> = ({
  x = 1440,
  y = 490,
  rotation = 0,
}) => (
  <g {...outline}>
    <path
      d={`M${x + 17} ${y + 20}V770h-45m13 0h91`}
      fill="none"
      stroke="#527784"
      strokeWidth="19"
    />
    <path d={`M${x + 17} ${y + 20}V760`} fill="none" stroke="#9abebc" strokeWidth="8" />
    <g transform={`translate(${x} ${y}) rotate(${rotation})`}>
      <circle r="50" fill={C.gold} />
      <circle r="36" fill="#ebf6e8" strokeWidth="4" />
      {[0, 72, 144, 216, 288].map((a) => (
        <path key={a} d="M0-9v-24" transform={`rotate(${a})`} stroke={C.blue} strokeWidth="10" />
      ))}
      <circle r="11" fill={C.coral} strokeWidth="4" />
    </g>
  </g>
);

export const Rope: React.FC<{
  cartX: number;
  hangerY: number;
  pulleyY?: number;
  progress?: number;
}> = ({ cartX, hangerY, pulleyY = 490, progress = 1 }) => (
  <path
    d={`M${cartX + 30} 440L1440 ${pulleyY - 50}A50 50 0 0 1 1490 ${pulleyY}V${hangerY}`}
    fill="none"
    stroke={C.coral}
    strokeWidth="8"
    strokeLinecap="round"
    pathLength="1"
    strokeDasharray="1"
    strokeDashoffset={1 - clamp(progress)}
  />
);

export const Level: React.FC<{ x: number; y: number; bubble: number; scale?: number }> = ({
  x,
  y,
  bubble,
  scale = 1,
}) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`} {...outline}>
    <rect x="-150" y="-39" width="300" height="78" rx="24" fill={C.blue} />
    <rect x="-105" y="-23" width="210" height="46" rx="20" fill="#e6f0a5" strokeWidth="4" />
    <ellipse cx={bubble} rx="28" ry="17" fill={C.white} stroke="#96ba6c" strokeWidth="3" />
    <path d="M-28-23v46M28-23v46" stroke={C.deep} strokeWidth="4" />
    <circle cx="-126" r="7" fill="#b9cbf0" stroke="none" />
    <circle cx="126" r="7" fill="#b9cbf0" stroke="none" />
  </g>
);

export const Scale: React.FC<{ x: number; y: number; reading: string; pressed?: number }> = ({
  x,
  y,
  reading,
  pressed = 0,
}) => (
  <g transform={`translate(${x} ${y})`} {...outline}>
    <ellipse cx="0" cy="114" rx="184" ry="23" fill="#26434c" stroke="none" opacity=".12" />
    <path d="M-161 19H161l28 85H-189Z" fill={C.cream} />
    <path d="M-161 20H161l28 85H159l-19-57H-143l-15 56h-31Z" fill="#e3bc8d" stroke="none" />
    <rect x="-100" y="40" width="160" height="47" rx="9" fill="#bfded1" strokeWidth="4" />
    <Label x={-20} y={75} size={31}>
      {reading}
    </Label>
    <circle cx="102" cy="63" r="14" fill={C.coral} strokeWidth="4" />
    <g transform={`translate(0 ${pressed})`}>
      <path d="M-172-11l25-23h294l25 23v22h-344Z" fill="#d5ebe2" />
      <path d="M-167-10H167" stroke="white" strokeWidth="5" />
    </g>
  </g>
);

export const Computer: React.FC<{
  x: number;
  y: number;
  scale?: number;
  children: React.ReactNode;
}> = ({ x, y, scale = 1, children }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`} {...outline}>
    <path d="M263 362v90l-90 34h305l-85-34v-90" fill="#9ab9c0" />
    <rect x="-27" y="-29" width="704" height="417" rx="35" fill={C.blue} />
    <rect x="-8" y="-10" width="666" height="366" rx="18" fill="#edf8ef" strokeWidth="4" />
    <g stroke="none">{children}</g>
    <circle cx="326" cy="372" r="6" fill={C.teal} stroke="none" />
  </g>
);

export const Plot: React.FC<{
  p: number;
  highlight?: number;
  slope?: number;
  kind?: 'velocity' | 'inverse' | 'force';
}> = ({ p, highlight = 0, slope = 0, kind = 'velocity' }) => {
  const points = plotPoints(kind);
  return (
    <g>
      <rect width="650" height="348" rx="16" fill="#edf8ef" />
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} d={`M59 ${54 + i * 50}H594`} stroke="#d1e2d9" strokeWidth="2" />
      ))}
      <path d="M59 27V284H606" stroke={C.ink} strokeWidth="4" fill="none" />
      <Label x={30} y={40} size={27}>
        {kind === 'inverse' ? '1/a' : kind === 'force' ? 'a' : 'v'}
      </Label>
      <Label x={609} y={319} size={27}>
        {kind === 'inverse' ? 'M' : kind === 'force' ? 'm₂' : 't'}
      </Label>
      <path
        d="M73 253L503 73"
        fill="none"
        stroke={C.teal}
        strokeWidth="7"
        strokeLinecap="round"
        pathLength="1"
        strokeDasharray="1"
        strokeDashoffset={1 - clamp(p)}
      />
      {points.map(({ x, y }, i) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          r="5.5"
          fill={C.deep}
          opacity={p >= i / (points.length - 1) ? 1 : 0}
        />
      ))}
      {highlight > 0 && (
        <rect
          x="108"
          y="98"
          width={346 * clamp(highlight)}
          height="151"
          rx="14"
          fill="#f7c35d22"
          stroke={C.gold}
          strokeWidth="4"
          strokeDasharray="9 6"
        />
      )}
      {slope > 0 && (
        <g opacity={clamp(slope)}>
          <path
            d="M159 217H417V109"
            fill="none"
            stroke={C.coral}
            strokeWidth="4"
            strokeDasharray="8 5"
          />
          <Label x={291} y={246} size={22} color={C.coral}>
            Δt
          </Label>
          <Label x={448} y={172} size={22} color={C.coral}>
            Δv
          </Label>
          <Label x={377} y={47} size={30}>
            斜率 = 加速度
          </Label>
        </g>
      )}
      <Label x={571} y={337} size={17} color="#668577">
        关系示意
      </Label>
    </g>
  );
};
