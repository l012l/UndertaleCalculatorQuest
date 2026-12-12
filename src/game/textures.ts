import type Phaser from 'phaser';

function makePixelCanvas(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void
): void {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  scene.textures.addCanvas(key, canvas);
}

function drawGridPixels(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  palette: Record<string, string>,
  scale = 1
): void {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
}

export function registerCombatTextures(scene: Phaser.Scene): void {
  // 1. Player Crimson Pixel Heart (16x16 scaled 2x => 32x32)
  // Reserved crimson focal point against monochrome world
  makePixelCanvas(scene, 'pixel-heart', 32, 32, (ctx) => {
    const palette: Record<string, string> = {
      R: '#c82832',
      H: '#e86870',
      D: '#7a141b',
      O: '#f4f4f2',
    };
    const rows = [
      '................',
      '..OOOO....OOOO..',
      '.ORRRRO..ORRRRO.',
      '.ORHHROOORRRRDO.',
      '.ORHRRRRRRRRRDO.',
      '.ORRRRRRRRRRRDO.',
      '.ORRRRRRRRRRRDO.',
      '..ORRRRRRRRRDO..',
      '..ORRRRRRRRRDO..',
      '...ORRRRRRRDO...',
      '....ORRRRRDO....',
      '.....ORRRDO.....',
      '......ORDO......',
      '.......OO.......',
      '................',
      '................',
    ];
    drawGridPixels(ctx, rows, palette, 2);
  });

  // 1b. Differentiated Guest Pixel Hearts (Monochrome indie aesthetic)
  const guestRows = [
    '................',
    '..OOOO....OOOO..',
    '.OBBBBO..OBBBBO.',
    '.OBHHBOOOBBBBDO.',
    '.OBHBBBBBBBBBDO.',
    '.OBBBBBBBBBBBDO.',
    '.OBBBBBBBBBBDO..'.padEnd(16, '.'),
    '..OBBBBBBBBBDO..',
    '..OBBBBBCCCCDO..',
    '...OBBBBCCDO....',
    '....OBBBBCDO....',
    '.....OBBBDO.....',
    '......OBDO......',
    '.......OO.......',
    '................',
    '................',
  ];

  makePixelCanvas(scene, 'pixel-heart-guest-1', 32, 32, (ctx) => {
    drawGridPixels(
      ctx,
      guestRows,
      { O: '#0a0a0c', B: '#f4f4f2', H: '#ffffff', C: '#b8b8c0', D: '#6e6e78' },
      2
    );
  });

  makePixelCanvas(scene, 'pixel-heart-guest-2', 32, 32, (ctx) => {
    const hollowRows = [
      '................',
      '..OOOO....OOOO..',
      '.OBBBBO..OBBBBO.',
      '.OB..BOOOB..BDO.',
      '.OB...BBB...BDO.',
      '.OB....H....BDO.',
      '.OB...HHH...BDO.',
      '..OB...H...BDO..',
      '..OB.......BDO..',
      '...OB.....BDO...',
      '....OB...BDO....',
      '.....OB.BDO.....',
      '......OBDO......',
      '.......OO.......',
      '................',
      '................',
    ];
    drawGridPixels(
      ctx,
      hollowRows,
      { O: '#050506', B: '#c4c4cc', H: '#f4f4f2', D: '#787882' },
      2
    );
  });

  makePixelCanvas(scene, 'pixel-heart-guest-3', 32, 32, (ctx) => {
    drawGridPixels(
      ctx,
      guestRows,
      { O: '#f4f4f2', B: '#34343d', H: '#747480', C: '#1d1d24', D: '#141418' },
      2
    );
  });

  // 2. LA MANO DEL RESULTADO — Strict Monochrome Animated Hand Frames (24x24 scaled 2x => 48x48)
  const monoHandPalette: Record<string, string> = {
    W: '#f4f4f2', // Pure white glove
    G: '#b8b8be', // Light grey highlight
    S: '#74747c', // Mid grey shading
    D: '#1e1e23', // Charcoal outline
    C: '#09090b', // Deep black cuff
  };

  // Frame A: Idle hovering open palm
  const handIdleRows = [
    '........................',
    '......DD..DD..DD........',
    '.....DWWDDWWDDWWD..DD...',
    '.....DWWDDWWDDWWD.DWWD..',
    '.....DWWSWWWSWWWSWWSSD..',
    '..DD.DWWSWWWSWWWSWWSD...',
    '.DWWDDWWSWWWSWWWSWWD....',
    '.DWWSWWWWWWWWWWWWWD.....',
    '..DWSWWWWWGWWGWWWWD.....',
    '..DWSWWWWGWWWWGWWSD.....',
    '...DWKWWWGWSSWGWWSD.....'.replace('K', 'D'),
    '...DWDWWWWGWWGWWWSD.....',
    '....DDWWWWWWWWWWWSD.....',
    '.....DWWWWWWWWWWSD......',
    '.....DSSSSSSSSSSSD......',
    '......DDDDDDDDDDD.......',
    '......DWWWWWWWWWD.......',
    '......DCCCCCCCCCD.......',
    '......DCCWCCCWCCD.......',
    '......DCCCCCCCCCD.......',
    '.......DDDDDDDDD........',
    '........................',
    '........................',
    '........................',
  ];

  // Frame B: Telegraph clenched anticipation fist
  const handTelegraphRows = [
    '........................',
    '........................',
    '........................',
    '........................',
    '.....DDDDDDDDDDDD.......',
    '....DWWWDWWWDWWWDD......',
    '....DWWSWWWWWSWWSD......',
    '..DDDWWSDWWWSWWSDD......',
    '.DWWDWWWWWWWWWWWWSD.....',
    '.DWSSWWWWWGGGGWWWSD.....',
    '..DWDWWWWGWWWWGWWSD.....',
    '..DWDWWWWGWSSWGWWSD.....',
    '...DDWWWWGWWWWGWWSD.....',
    '....DWWWWWGGGGWWWSD.....',
    '....DSSSSSSSSSSSSSD.....',
    '.....DDDDDDDDDDDDD......',
    '......DWWWWWWWWWD.......',
    '......DCCCCCCCCCD.......',
    '......DCCWCCCWCCD.......',
    '......DCCCCCCCCCD.......',
    '.......DDDDDDDDD........',
    '........................',
    '........................',
    '........................',
  ];

  // Frame C: Cast / Pointing release pose
  const handCastRows = [
    '..........DD............',
    '.........DWWD...........',
    '.........DWSD...........',
    '.........DWSD...........',
    '......DD.DWSD.DD........',
    '.....DWWDDWSDDWWD.......',
    '.....DWWSWWWWWWSD..DD...',
    '..DD.DWWSWWWWWWSD.DWWD..',
    '.DWWDDWWWWWWWWWWSDWSD...',
    '..DWSWWWWGGGGWWWWSD.....',
    '...DWDWWGWWWWGWWWSD.....',
    '...DWDWWGWWWWGWWWSD.....',
    '....DDWWWGGGGWWWWSD.....',
    '.....DWWWWWWWWWWSD......',
    '.....DSSSSSSSSSSSD......',
    '......DDDDDDDDDDD.......',
    '......DWWWWWWWWWD.......',
    '......DCCCCCCCCCD.......',
    '......DCCWCCCWCCD.......',
    '......DCCCCCCCCCD.......',
    '.......DDDDDDDDD........',
    '........................',
    '........................',
    '........................',
  ];

  const registerSide = (suffix: string, rows: string[]) => {
    makePixelCanvas(scene, `boss-hand-left-${suffix}`, 48, 48, (ctx) => {
      drawGridPixels(ctx, rows, monoHandPalette, 2);
    });
    makePixelCanvas(scene, `boss-hand-right-${suffix}`, 48, 48, (ctx) => {
      const mirrored = rows.map((r) => r.split('').reverse().join(''));
      drawGridPixels(ctx, mirrored, monoHandPalette, 2);
    });
  };

  registerSide('idle', handIdleRows);
  registerSide('telegraph', handTelegraphRows);
  registerSide('cast', handCastRows);

  // 3. Monochrome Projectile: Crisp White/Grey Needle Shard (14x14)
  makePixelCanvas(scene, 'proj-shard', 14, 14, (ctx) => {
    ctx.fillStyle = '#050506';
    ctx.fillRect(4, 0, 6, 14);
    ctx.fillRect(0, 4, 14, 6);
    ctx.fillStyle = '#f4f4f2';
    ctx.fillRect(5, 1, 4, 12);
    ctx.fillRect(1, 5, 12, 4);
    ctx.fillStyle = '#74747c';
    ctx.fillRect(6, 5, 2, 4);
    ctx.fillRect(5, 6, 4, 2);
  });

  // 4. Monochrome Projectile: Hollow White Ring Orb (14x14)
  makePixelCanvas(scene, 'proj-orb', 14, 14, (ctx) => {
    ctx.fillStyle = '#f4f4f2';
    ctx.fillRect(3, 1, 8, 12);
    ctx.fillRect(1, 3, 12, 8);
    ctx.fillStyle = '#050506';
    ctx.fillRect(4, 4, 6, 6);
    ctx.fillStyle = '#b8b8be';
    ctx.fillRect(6, 6, 2, 2);
  });

  // 5. Monochrome Projectile: Stepped Geometric Void Block (16x16)
  makePixelCanvas(scene, 'proj-block', 16, 16, (ctx) => {
    ctx.fillStyle = '#f4f4f2';
    ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = '#141418';
    ctx.fillRect(4, 4, 8, 8);
    ctx.fillStyle = '#f4f4f2';
    ctx.fillRect(6, 6, 4, 4);
  });

  // 6. Spark Particle (6x6)
  makePixelCanvas(scene, 'pixel-spark', 6, 6, (ctx) => {
    ctx.fillStyle = '#f4f4f2';
    ctx.fillRect(1, 1, 4, 4);
  });

  // 7. Monochrome Pixel Crown for Co-op Leader inside Arena (16x12)
  makePixelCanvas(scene, 'pixel-crown', 16, 12, (ctx) => {
    drawGridPixels(
      ctx,
      [
        '................',
        '.W....WW....W...',
        '.WW..WWWW..WW...',
        '.WWWWWWWWWWWW...',
        '.WGWWGWWWGWWG...',
        '.WWWWWWWWWWWW...',
        '.WGGGGGGGGGGW...',
        '..WWWWWWWWWW....',
        '................',
      ],
      { W: '#f4f4f2', G: '#9a9aa2' },
      1
    );
  });
}

/**
 * Shared crimson heart texture resolver; preserves an extensible heartColor hook
 * for future unlockable color customization without altering multiplayer logic.
 */
export function resolveHeartTextureKey(_slotIndex = 0, _heartColor?: string): string {
  return 'pixel-heart';
}

/**
 * Generates a compact 14x14 deterministic pixel avatar texture (or loads custom avatar_url
 * asynchronously onto the same canvas texture) so every co-op player displays an avatar above their heart.
 */
export function ensureParticipantAvatarTexture(
  scene: Phaser.Scene,
  userId: string,
  username: string,
  avatarUrl?: string | null
): string {
  const key = `avatar-badge-${userId}`;
  if (!scene.textures.exists(key)) {
    const hash = Array.from(username || 'P').reduce(
      (acc, ch) => acc * 31 + ch.charCodeAt(0),
      7
    );
    const fg = hash % 2 === 0 ? '#f4f4f2' : '#c8c8d0';

    const canvas = document.createElement('canvas');
    canvas.width = 14;
    canvas.height = 14;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#0e0e11';
      ctx.fillRect(0, 0, 14, 14);
      ctx.strokeStyle = '#5a5a66';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, 13, 13);

      ctx.fillStyle = fg;
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 3; x++) {
          const bit = (hash >> ((y * 3 + x) % 24)) & 1;
          if (bit === 1 || (y === 2 && x === 2)) {
            ctx.fillRect(2 + x * 2, 2 + y * 2, 2, 2);
            if (x < 2) ctx.fillRect(2 + (4 - x) * 2, 2 + y * 2, 2, 2);
          }
        }
      }

      const canvasTex = scene.textures.addCanvas(key, canvas);
      if (avatarUrl && canvasTex) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (!scene.sys?.isActive() || !scene.textures.exists(key)) return;
          try {
            ctx.clearRect(0, 0, 14, 14);
            ctx.drawImage(img, 1, 1, 12, 12);
            ctx.strokeStyle = '#787886';
            ctx.strokeRect(0.5, 0.5, 13, 13);
            canvasTex.refresh();
          } catch {
            // Keep deterministic sigil fallback on tainted canvas / error
          }
        };
        img.src = avatarUrl;
      }
    }
  }
  return key;
}
