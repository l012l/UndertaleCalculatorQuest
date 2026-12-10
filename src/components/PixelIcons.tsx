import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

/** Crisp 16x16 retro pixel heart — pure crimson with clean pixel outline */
export const PixelHeartIcon: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    shapeRendering="crispEdges"
  >
    <path
      d="M2 3H6V4H7V5H9V4H10V3H14V4H15V8H14V10H12V12H10V14H6V12H4V10H2V8H1V4H2V3Z"
      fill="#c82832"
    />
    <path d="M3 4H5V5H3V4Z" fill="#e56b72" />
    <path d="M12 10H14V8H15V4H14V8H13V10H11V12H9V14H10V12H12V10Z" fill="#7a141b" />
  </svg>
);

/** Crisp pixel gear icon in monochrome */
export const PixelGearIcon: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    shapeRendering="crispEdges"
  >
    <path
      d="M6 1H10V3H12V2H14V4H13V6H15V10H13V12H14V14H12V13H10V15H6V13H4V14H2V12H3V10H1V6H3V4H2V2H4V3H6V1ZM6 6V10H10V6H6Z"
      fill="currentColor"
    />
  </svg>
);

/** Deterministic monochrome pixel sigil avatar derived from username */
export const PixelAvatarBadge: React.FC<{ username: string; size?: number }> = ({
  username,
  size = 24,
}) => {
  const hash = Array.from(username).reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
  const fg = hash % 2 === 0 ? '#f4f4f2' : '#b4b4bc';

  const cells: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      const bit = (hash >> ((y * 3 + x) % 24)) & 1;
      if (bit === 1 || (y === 2 && x === 2)) {
        cells.push({ x, y });
        if (x < 2) cells.push({ x: 4 - x, y });
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      shapeRendering="crispEdges"
      className="border border-[#383840]"
      style={{ backgroundColor: '#0e0e11' }}
    >
      {cells.map((c, idx) => (
        <rect key={idx} x={c.x + 1} y={c.y + 1} width={1} height={1} fill={fg} />
      ))}
    </svg>
  );
};
