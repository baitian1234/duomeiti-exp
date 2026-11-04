import React from 'react';
import { C, Label } from '../Artwork';
import { ease, arrive } from '../motion';

export const Camera: React.FC<{
  zoom?: number;
  cx?: number;
  cy?: number;
  children: React.ReactNode;
}> = ({ zoom = 1, cx = 960, cy = 540, children }) => (
  <g transform={`translate(${cx} ${cy}) scale(${zoom}) translate(${-cx} ${-cy})`}>{children}</g>
);

export const Hint: React.FC<{
  x: number;
  y: number;
  t: number;
  start: number;
  children: React.ReactNode;
  color?: string;
}> = ({ x, y, t, start, children, color = C.ink }) => (
  <g
    opacity={ease(t, start, start + 0.35)}
    transform={`translate(0,${(1 - arrive(t, start)) * 18})`}
  >
    <Label x={x} y={y} color={color}>
      {children}
    </Label>
  </g>
);

export const Check: React.FC<{ x: number; y: number; p: number }> = ({ x, y, p }) => (
  <g transform={`translate(${x} ${y}) scale(${Math.max(0.001, p)})`}>
    <circle r="28" fill={C.teal} stroke={C.ink} strokeWidth="4" />
    <path
      d="M-13 0l9 10 19-22"
      fill="none"
      stroke="white"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </g>
);

export const Hand: React.FC<{ x: number; y: number; angle?: number; scale?: number }> = ({
  x,
  y,
  angle = 0,
  scale = 1,
}) => (
  <g
    transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}
    stroke={C.ink}
    strokeWidth="5"
    strokeLinejoin="round"
    strokeLinecap="round"
  >
    <path d="M-21-850h44L21-29h-42Z" fill="#eafff6" />
    <path
      d="M-24-40l-10 39q-4 24 19 26 17 24 38-1 20-2 16-25L25-38q-10-13-20 1-12-16-20-1Z"
      fill={C.gold}
    />
  </g>
);
