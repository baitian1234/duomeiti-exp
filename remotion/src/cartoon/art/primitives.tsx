import React from 'react';

export const C = {
  ink: '#28364d',
  cream: '#fff5df',
  teal: '#39b8ac',
  deep: '#218b8c',
  blue: '#586fb5',
  coral: '#ef7660',
  gold: '#f7c35d',
  white: '#fffdf5',
  pale: '#d7eee4',
  wood: '#e9b787',
};

export const outline = {
  stroke: C.ink,
  strokeWidth: 6,
  strokeLinejoin: 'round' as const,
  strokeLinecap: 'round' as const,
};

export const Label: React.FC<{
  x: number;
  y: number;
  children: React.ReactNode;
  size?: number;
  color?: string;
  anchor?: 'start' | 'middle' | 'end';
}> = ({ x, y, children, size = 34, color = C.ink, anchor = 'middle' }) => (
  <text
    x={x}
    y={y}
    fill={color}
    stroke="none"
    fontSize={size}
    fontWeight={700}
    textAnchor={anchor}
    fontFamily="PingFang SC, Microsoft YaHei, sans-serif"
  >
    {children}
  </text>
);

export const Arrow: React.FC<{
  x: number;
  y: number;
  dx: number;
  dy?: number;
  color?: string;
  label?: string;
}> = ({ x, y, dx, dy = 0, color = C.coral, label }) => {
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return (
    <g>
      <path d={`M${x} ${y}l${dx} ${dy}`} stroke={color} strokeWidth="10" strokeLinecap="round" />
      <path
        d="M-21-15L4 0-21 15"
        transform={`translate(${x + dx} ${y + dy}) rotate(${angle})`}
        fill={color}
        stroke={color}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      {label && (
        <Label x={x + dx / 2} y={y + dy / 2 - 20} size={37} color={color}>
          {label}
        </Label>
      )}
    </g>
  );
};

export const Spark: React.FC<{ x: number; y: number; scale?: number; color?: string }> = ({
  x,
  y,
  scale = 1,
  color = C.gold,
}) => (
  <path
    d="M0-21L7-7 21 0 7 7 0 21-7 7-21 0-7-7Z"
    transform={`translate(${x} ${y}) scale(${scale})`}
    fill={color}
  />
);
