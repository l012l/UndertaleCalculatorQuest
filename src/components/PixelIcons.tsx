import React, { useState, useEffect } from 'react';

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

/** Differentiated pixel heart icon for party HUD (slot 0 crimson leader, slots 1..3 monochrome guests) */
export const CoopHeartIcon: React.FC<{
  slotIndex: number;
  alive?: boolean;
  size?: number;
  className?: string;
}> = ({ slotIndex, alive = true, size = 14, className = '' }) => {
  if (!alive) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`opacity-45 ${className}`}
        shapeRendering="crispEdges"
      >
        <path
          d="M2 3H6V4H7V5H9V4H10V3H14V4H15V8H14V10H12V12H10V14H6V12H4V10H2V8H1V4H2V3Z"
          stroke="#6e6e78"
          strokeWidth="1.4"
        />
      </svg>
    );
  }
  if (slotIndex === 0) {
    return <PixelHeartIcon size={size} className={className} />;
  }
  const fill =
    slotIndex === 1 ? '#f4f4f2' : slotIndex === 2 ? 'none' : '#3a3a44';
  const stroke =
    slotIndex === 1 ? '#8e8e98' : slotIndex === 2 ? '#c8c8d0' : '#f4f4f2';

  return (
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
        fill={fill}
        stroke={stroke}
        strokeWidth="1.2"
      />
      {slotIndex === 2 && <rect x="7" y="7" width="2" height="2" fill="#f4f4f2" />}
    </svg>
  );
};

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

/** Minimalist pixel friends icon */
export const PixelFriendsIcon: React.FC<IconProps> = ({ size = 16, className = '' }) => (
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
      d="M4 3H7V6H4V3ZM2 8H9V13H7V10H4V13H2V8ZM10 4H13V7H10V4ZM10 9H14V13H12V11H10V9Z"
      fill="currentColor"
    />
  </svg>
);

/** Minimalist pixel notification bell icon */
export const PixelBellIcon: React.FC<IconProps> = ({ size = 16, className = '' }) => (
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
      d="M7 1H9V3H11V5H12V10H14V12H2V10H4V5H5V3H7V1ZM6 13H10V15H6V13Z"
      fill="currentColor"
    />
  </svg>
);

/** Minimalist pixel plus icon */
export const PixelPlusIcon: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    shapeRendering="crispEdges"
  >
    <path d="M7 2H9V7H14V9H9V14H7V9H2V7H7V2Z" fill="currentColor" />
  </svg>
);

/** Small monochrome pixel crown for room leader */
export const PixelCrownIcon: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 12"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    shapeRendering="crispEdges"
  >
    <path
      d="M1 2H3V5H5V3H7V1H9V3H11V5H13V2H15V10H1V2ZM3 11H13V12H3V11Z"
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
      className="border border-[#383840] shrink-0"
      style={{ backgroundColor: '#0e0e11' }}
    >
      {cells.map((c, idx) => (
        <rect key={idx} x={c.x + 1} y={c.y + 1} width={1} height={1} fill={fg} />
      ))}
    </svg>
  );
};

/** Unified square player avatar: renders custom uploaded photo or deterministic pixel fallback */
export const PlayerAvatar: React.FC<{
  username: string;
  avatarUrl?: string | null;
  size?: number;
  online?: boolean;
  showOnlineDot?: boolean;
  className?: string;
}> = ({
  username,
  avatarUrl,
  size = 28,
  online = false,
  showOnlineDot = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const dotSize = Math.max(6, Math.round(size * 0.24));

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {avatarUrl && !imgFailed ? (
        <img
          src={avatarUrl}
          alt={`Avatar de ${username}`}
          width={size}
          height={size}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover border border-[#3a3a44] bg-[#0c0c0f]"
        />
      ) : (
        <PixelAvatarBadge username={username} size={size} />
      )}
      {showOnlineDot && (
        <span
          aria-label={online ? 'Conectado' : 'Desconectado'}
          title={online ? 'En línea' : 'Desconectado'}
          className={`absolute -bottom-0.5 -right-0.5 border border-[#050506] ${
            online ? 'bg-[#f4f4f2]' : 'bg-[#46464f]'
          }`}
          style={{ width: dotSize, height: dotSize }}
        />
      )}
    </span>
  );
};
