import { useEffect, useRef } from 'react';
import { Participant, Prize } from '../types/lottery';
import { soundEngine } from '../utils/soundEngine';

interface CelestialVortexProps {
  activePrize: Prize | null;
  eligibleParticipants: Participant[];
  targetWinners: Participant[];
  isSpinning: boolean;
  spinTrigger: number;
  celebrating: boolean;
  paused?: boolean;
  onSpinRequest?: () => void;
  onSpinComplete: () => void;
}

interface OrbitNode {
  participant: Participant;
  theta: number;
  phi: number;
  radius: number;
}

interface SnowParticle {
  angle: number;
  radius: number;
  yOffset: number;
  size: number;
  speed: number;
  phase: number;
  tint: string;
}

interface TrailSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface TwinkleStar {
  x: number;
  y: number;
  size: number;
  phase: number;
}

const CANVAS_W = 860;
const CANVAS_H = 560;
const GLOBE_CX = 430;
const GLOBE_CY = 258;
const GLOBE_R = 232;

function createInitialSnowParticles(): SnowParticle[] {
  const tints = ['#FFFDF7', '#FFF6D1', '#D1FAE5', '#FFE4E6'];
  return Array.from({ length: 76 }, (_, i) => ({
    angle: (i / 76) * Math.PI * 2 + (i % 7) * 0.37,
    radius: 26 + ((i * 37) % 196),
    yOffset: -195 + ((i * 53) % 355),
    size: 1.4 + (i % 4) * 0.9,
    speed: 0.45 + (i % 5) * 0.22,
    phase: i * 0.85,
    tint: tints[i % tints.length],
  }));
}

function createTwinkleStars(): TwinkleStar[] {
  return Array.from({ length: 28 }, (_, i) => {
    const angle = (i * 2.39996) % (Math.PI * 2);
    const dist = 38 + ((i * 29) % 175);
    return {
      x: GLOBE_CX + Math.cos(angle) * dist,
      y: GLOBE_CY - 45 + Math.sin(angle) * (dist * 0.62),
      size: 2.2 + (i % 3) * 1.4,
      phase: i * 0.9,
    };
  });
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number
) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.28;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHollyCluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  flipX = 1
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * flipX, scale);

  // Two lush evergreen holly leaves
  const drawLeaf = (rot: number, fill: string) => {
    ctx.save();
    ctx.rotate(rot);
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#86EFAC';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, -10, 22, -4);
    ctx.quadraticCurveTo(14, 2, 24, 6);
    ctx.quadraticCurveTo(11, 10, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  drawLeaf(-0.48, '#15803D');
  drawLeaf(0.42, '#166534');
  drawLeaf(0.02, '#16A34A');

  // Three glossy red holly berries
  const berries = [
    [0, -2],
    [5, 3],
    [-4, 4],
  ];
  for (const [bx, by] of berries) {
    ctx.fillStyle = '#E11D48';
    ctx.beginPath();
    ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFE4E6';
    ctx.beginPath();
    ctx.arc(bx - 1.1, by - 1.1, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawTinyStocking(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bodyColor: string,
  stripeColor: string,
  tilt: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  // Leg & foot of Christmas stocking
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.roundRect(-4.5, 0, 9, 13, 3);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(2.5, 13.5, 6.8, 4.2, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Stripe accent
  ctx.fillStyle = stripeColor;
  ctx.fillRect(-4.3, 5.5, 8.6, 2.4);

  // Fluffy white snow cuff
  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.roundRect(-5.6, -2.5, 11.2, 4.2, 2);
  ctx.fill();

  ctx.restore();
}

function drawSnowflakeMagicCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rotOuter: number,
  rotInner: number,
  energy: number,
  celebrating: boolean
) {
  // Outer dotted golden rune halo
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotOuter);

  const outerR = 204;
  ctx.strokeStyle = celebrating
    ? 'rgba(255, 228, 125, 0.72)'
    : `rgba(255, 224, 125, ${0.32 + energy * 0.45})`;
  ctx.lineWidth = 1.6 + energy * 0.8;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([4, 9]);
  ctx.strokeStyle = `rgba(52, 211, 153, ${0.32 + energy * 0.42})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, outerR - 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 12 crystalline snowflake rune nodes on outer halo
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const rx = Math.cos(a) * (outerR - 4.5);
    const ry = Math.sin(a) * (outerR - 4.5);
    ctx.fillStyle = i % 2 === 0 ? '#FFE27D' : '#FB7185';
    ctx.beginPath();
    ctx.arc(rx, ry, i % 2 === 0 ? 3.2 : 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 8-pointed interlocking golden star mandala
  const starR = 176;
  ctx.strokeStyle = `rgba(255, 224, 125, ${0.26 + energy * 0.48})`;
  ctx.lineWidth = 1.4 + energy * 0.7;
  for (let offset = 0; offset < 2; offset++) {
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const a = (i * Math.PI) / 2 + offset * (Math.PI / 4);
      const px = Math.cos(a) * starR;
      const py = Math.sin(a) * starR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // 6-pointed sacred snowflake rays radiating outward
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    ctx.strokeStyle = `rgba(255, 236, 165, ${0.24 + energy * 0.42})`;
    ctx.lineWidth = 1.2 + energy * 0.5;
    ctx.beginPath();
    ctx.moveTo(cosA * 46, sinA * 46);
    ctx.lineTo(cosA * 184, sinA * 184);
    ctx.stroke();

    // Snowflake chevron barbs along each branch
    for (const dist of [126, 158]) {
      const bx = cosA * dist;
      const by = sinA * dist;
      const barbLen = 14;
      for (const dir of [-1, 1]) {
        const ba = a + dir * 0.72;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - Math.cos(ba) * barbLen, by - Math.sin(ba) * barbLen);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Counter-rotating inner crimson-emerald sacred hexagram ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotInner);

  const innerR = 132;
  ctx.strokeStyle = `rgba(244, 63, 94, ${0.32 + energy * 0.48})`;
  ctx.lineWidth = 1.6 + energy * 0.8;
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.stroke();

  // Two counter-facing equilateral triangles (Star of Christmas Magic)
  for (let tri = 0; tri < 2; tri++) {
    ctx.strokeStyle =
      tri === 0
        ? `rgba(255, 224, 125, ${0.34 + energy * 0.46})`
        : `rgba(52, 211, 153, ${0.32 + energy * 0.44})`;
    ctx.lineWidth = 1.5 + energy * 0.6;
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i * Math.PI * 2) / 3 + (tri === 1 ? Math.PI : 0);
      const px = Math.cos(a) * innerR;
      const py = Math.sin(a) * innerR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Central glowing Star of Bethlehem emblem
  drawFourPointStar(
    ctx,
    0,
    0,
    24 + energy * 18,
    celebrating ? '#FFFDF5' : '#FFE27D',
    0.45 + energy * 0.5
  );
  ctx.restore();
}

function drawSantaSleighAndReindeer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  headingAngle: number,
  scale: number,
  bob: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(headingAngle);
  ctx.scale(scale, scale);

  // Golden magic reins connecting sleigh to reindeer
  ctx.strokeStyle = 'rgba(255, 232, 145, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-6, -3);
  ctx.quadraticCurveTo(18, 3 + bob * 0.4, 42, -5 + bob);
  ctx.stroke();

  // --- Adorable Crimson & Gold Santa Sleigh (rear-left) ---
  // Golden curved sled runner
  ctx.strokeStyle = '#FFE27D';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-42, 12);
  ctx.lineTo(-10, 12);
  ctx.quadraticCurveTo(-2, 12, 0, 5);
  ctx.stroke();

  // Runner struts
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-34, 11);
  ctx.lineTo(-32, 5);
  ctx.moveTo(-16, 11);
  ctx.lineTo(-16, 5);
  ctx.stroke();

  // Colorful wrapped Christmas gift boxes piled in the sleigh
  ctx.fillStyle = '#16A34A';
  ctx.fillRect(-35, -9, 9, 9);
  ctx.fillStyle = '#FFE27D';
  ctx.fillRect(-31.5, -9, 2, 9);

  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(-26, -12, 8, 12);
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(-23, -12, 2, 12);

  // Cute miniature Santa hat & silhouette at front of sleigh
  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.arc(-15, -8, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.moveTo(-19, -10);
  ctx.lineTo(-14, -18);
  ctx.lineTo(-10, -10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.arc(-14, -18, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Sculpted candy-red sleigh body
  ctx.fillStyle = '#DC2626';
  ctx.strokeStyle = '#FFE27D';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-40, -5);
  ctx.quadraticCurveTo(-43, 6, -34, 7);
  ctx.lineTo(-10, 7);
  ctx.quadraticCurveTo(-2, 6, -3, -3);
  ctx.quadraticCurveTo(-11, 1, -22, 0);
  ctx.quadraticCurveTo(-32, -1, -40, -5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // --- Two Prancing Pixar-Cute Reindeer pulling the sleigh ---
  const drawReindeer = (rx: number, ry: number, isRudolph: boolean, stride: number) => {
    ctx.save();
    ctx.translate(rx, ry);

    // Legs (prancing motion)
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, 4);
    ctx.lineTo(-7 - stride * 2.5, 11);
    ctx.moveTo(4, 4);
    ctx.lineTo(8 + stride * 2.5, 10);
    ctx.stroke();

    // Warm caramel body
    ctx.fillStyle = '#B45309';
    ctx.beginPath();
    ctx.ellipse(0, 1, 8.5, 4.6, -0.08, 0, Math.PI * 2);
    ctx.fill();

    // Green & red festive collar scarf
    ctx.fillStyle = isRudolph ? '#16A34A' : '#DC2626';
    ctx.fillRect(4.5, -2.5, 3.2, 5.2);

    // Cute head & snout
    ctx.fillStyle = '#C26118';
    ctx.beginPath();
    ctx.ellipse(9.5, -4.2, 4.8, 3.4, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Antlers
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(8, -7);
    ctx.lineTo(6, -13);
    ctx.moveTo(6.8, -10.5);
    ctx.lineTo(9.5, -12.5);
    ctx.moveTo(10, -7);
    ctx.lineTo(11.5, -13);
    ctx.stroke();

    // Glowing Red Rudolph Nose!
    if (isRudolph) {
      const noseGlow = ctx.createRadialGradient(14.5, -4, 0.5, 14.5, -4, 8);
      noseGlow.addColorStop(0, 'rgba(255, 75, 92, 0.95)');
      noseGlow.addColorStop(0.5, 'rgba(255, 75, 92, 0.35)');
      noseGlow.addColorStop(1, 'rgba(255, 75, 92, 0)');
      ctx.fillStyle = noseGlow;
      ctx.beginPath();
      ctx.arc(14.5, -4, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FF3B4E';
      ctx.beginPath();
      ctx.arc(14.3, -4, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  drawReindeer(20, -2 + bob * 0.6, false, Math.sin(bob * 1.4));
  drawReindeer(44, -6 - bob * 0.7, true, Math.cos(bob * 1.4));

  ctx.restore();
}

function drawMiniatureChristmasVillage(
  ctx: CanvasRenderingContext2D,
  now: number,
  energy: number
) {
  // Soft snowy curved floor at bottom of snowglobe
  const snowGrad = ctx.createLinearGradient(0, 396, 0, 494);
  snowGrad.addColorStop(0, '#FFFDF7');
  snowGrad.addColorStop(0.55, '#E2F2EA');
  snowGrad.addColorStop(1, '#B8DEC9');
  ctx.fillStyle = snowGrad;
  ctx.beginPath();
  ctx.moveTo(GLOBE_CX - 235, 430);
  ctx.quadraticCurveTo(GLOBE_CX - 110, 398, GLOBE_CX, 412);
  ctx.quadraticCurveTo(GLOBE_CX + 115, 396, GLOBE_CX + 235, 430);
  ctx.lineTo(GLOBE_CX + 235, 505);
  ctx.lineTo(GLOBE_CX - 235, 505);
  ctx.closePath();
  ctx.fill();

  // --- Miniature Glowing Gingerbread Candy House (Left-Center) ---
  const hx = GLOBE_CX - 94;
  const hy = 414;

  // Cozy chimney with soft curling snow-puff smoke
  ctx.fillStyle = '#991B1B';
  ctx.fillRect(hx + 22, hy - 58, 12, 22);
  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.roundRect(hx + 20, hy - 61, 16, 5, 2.5);
  ctx.fill();

  const puffPhase = (now * 0.0012) % 1;
  ctx.fillStyle = `rgba(255, 253, 247, ${0.42 * (1 - puffPhase)})`;
  ctx.beginPath();
  ctx.arc(hx + 28 + Math.sin(now * 0.002) * 4, hy - 68 - puffPhase * 18, 4 + puffPhase * 4, 0, Math.PI * 2);
  ctx.fill();

  // Gingerbread cookie walls
  ctx.fillStyle = '#A15423';
  ctx.strokeStyle = '#FDE68A';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(hx - 34, hy - 34, 68, 42, 4);
  ctx.fill();
  ctx.stroke();

  // Peppermint candy-cane porch pillars on both sides
  for (const px of [hx - 31, hx + 27]) {
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(px, hy - 32, 4.5, 38);
    ctx.fillStyle = '#DC2626';
    for (let sy = 0; sy < 34; sy += 8) {
      ctx.fillRect(px, hy - 30 + sy, 4.5, 4);
    }
  }

  // Warm glowing golden arched doorway
  const doorGlow = ctx.createRadialGradient(hx, hy - 6, 2, hx, hy - 6, 26);
  doorGlow.addColorStop(0, `rgba(255, 228, 125, ${0.48 + energy * 0.25})`);
  doorGlow.addColorStop(1, 'rgba(255, 228, 125, 0)');
  ctx.fillStyle = doorGlow;
  ctx.beginPath();
  ctx.arc(hx, hy - 6, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFE27D';
  ctx.beginPath();
  ctx.roundRect(hx - 8, hy - 14, 16, 22, [8, 8, 0, 0]);
  ctx.fill();
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Glowing side windows
  for (const wx of [hx - 23, hx + 13]) {
    ctx.fillStyle = '#FFF3B0';
    ctx.beginPath();
    ctx.roundRect(wx, hy - 22, 10, 10, 2);
    ctx.fill();
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Steep frosted-snow Candy House Roof
  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.moveTo(hx - 44, hy - 32);
  ctx.lineTo(hx, hy - 66);
  ctx.lineTo(hx + 44, hy - 32);
  ctx.closePath();
  ctx.fill();

  // Thick fluffy white icing snow cap + scallops
  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.moveTo(hx - 46, hy - 31);
  ctx.lineTo(hx, hy - 68);
  ctx.lineTo(hx + 46, hy - 31);
  ctx.lineTo(hx + 36, hy - 29);
  ctx.lineTo(hx, hy - 57);
  ctx.lineTo(hx - 36, hy - 29);
  ctx.closePath();
  ctx.fill();

  // Colorful gumdrop candies along roof ridge
  const gumdrops = [
    [-26, -37, '#22C55E'],
    [-14, -47, '#FFE27D'],
    [0, -58, '#E11D48'],
    [14, -47, '#22C55E'],
    [26, -37, '#FFE27D'],
  ] as const;
  for (const [gx, gy, gColor] of gumdrops) {
    ctx.fillStyle = gColor;
    ctx.beginPath();
    ctx.arc(hx + gx, hy + gy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tiny hanging Christmas stockings right under the candy house eaves!
  drawTinyStocking(ctx, hx - 16, hy - 31, '#DC2626', '#FFE27D', 0.12);
  drawTinyStocking(ctx, hx + 16, hy - 31, '#16A34A', '#DC2626', -0.14);

  // Playful Peppermint Candy Cane standing beside the gingerbread house
  const ccx = hx + 52;
  const ccy = hy + 6;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#FFFDF7';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(ccx, ccy);
  ctx.lineTo(ccx, ccy - 22);
  ctx.arc(ccx + 6, ccy - 22, 6, Math.PI, 0, false);
  ctx.stroke();

  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(ccx, ccy - 1);
  ctx.lineTo(ccx, ccy - 22);
  ctx.arc(ccx + 6, ccy - 22, 6, Math.PI, 0, false);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // --- Miniature Snow-Capped Christmas Pine Trees (Right & Far-Left) ---
  const drawPineTree = (tx: number, ty: number, s: number) => {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(s, s);

    // Trunk
    ctx.fillStyle = '#78350F';
    ctx.fillRect(-4, 0, 8, 12);

    // 3 lush evergreen tiers
    const tiers = [
      { y: -4, w: 28, h: 24, col: '#14532D' },
      { y: -22, w: 23, h: 22, col: '#166534' },
      { y: -38, w: 17, h: 20, col: '#15803D' },
    ];
    for (const tier of tiers) {
      ctx.fillStyle = tier.col;
      ctx.beginPath();
      ctx.moveTo(-tier.w, tier.y);
      ctx.lineTo(0, tier.y - tier.h);
      ctx.lineTo(tier.w, tier.y);
      ctx.closePath();
      ctx.fill();

      // Snow tip trim
      ctx.fillStyle = 'rgba(255, 253, 247, 0.86)';
      ctx.beginPath();
      ctx.moveTo(-tier.w * 0.44, tier.y - tier.h * 0.56);
      ctx.lineTo(0, tier.y - tier.h);
      ctx.lineTo(tier.w * 0.44, tier.y - tier.h * 0.56);
      ctx.closePath();
      ctx.fill();
    }

    // Glowing red & gold ornaments
    const ornaments = [
      [-10, -10, '#EF4444'],
      [8, -12, '#FFE27D'],
      [-6, -26, '#FFE27D'],
      [7, -28, '#EF4444'],
      [0, -40, '#F43F5E'],
    ] as const;
    for (const [ox, oy, oCol] of ornaments) {
      ctx.fillStyle = oCol;
      ctx.beginPath();
      ctx.arc(ox, oy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shining golden tree-top star
    drawFourPointStar(ctx, 0, -61, 7.5, '#FFE27D', 0.96);

    ctx.restore();
  };

  drawPineTree(GLOBE_CX + 98, 412, 1.05);
  drawPineTree(GLOBE_CX + 144, 424, 0.78);
  drawPineTree(GLOBE_CX - 160, 422, 0.72);

  // Wrapped Christmas gift boxes sitting under the pine trees
  const drawGift = (gx: number, gy: number, w: number, h: number, boxCol: string, ribCol: string) => {
    ctx.fillStyle = boxCol;
    ctx.beginPath();
    ctx.roundRect(gx, gy, w, h, 2.5);
    ctx.fill();
    ctx.fillStyle = ribCol;
    ctx.fillRect(gx + w / 2 - 1.5, gy, 3, h);
    ctx.fillRect(gx, gy + h / 2 - 1.5, w, 3);
  };
  drawGift(GLOBE_CX + 62, 408, 16, 14, '#DC2626', '#FFE27D');
  drawGift(GLOBE_CX + 82, 412, 13, 12, '#16A34A', '#FFFDF7');
  drawGift(GLOBE_CX - 22, 412, 15, 13, '#F59E0B', '#DC2626');
}

function drawOrnateSnowglobePedestal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number
) {
  // Golden collar ring connecting glass globe to crimson pedestal
  const collarGrad = ctx.createLinearGradient(cx - 175, topY, cx + 175, topY);
  collarGrad.addColorStop(0, '#92400E');
  collarGrad.addColorStop(0.25, '#FFE27D');
  collarGrad.addColorStop(0.5, '#FFF7CC');
  collarGrad.addColorStop(0.75, '#F59E0B');
  collarGrad.addColorStop(1, '#92400E');
  ctx.fillStyle = collarGrad;
  ctx.beginPath();
  ctx.roundRect(cx - 164, topY, 328, 16, 8);
  ctx.fill();

  // Sculpted Royal Christmas Crimson Pedestal Body
  const baseGrad = ctx.createLinearGradient(cx - 210, topY + 12, cx + 210, topY + 72);
  baseGrad.addColorStop(0, '#6B0F1A');
  baseGrad.addColorStop(0.24, '#C81E32');
  baseGrad.addColorStop(0.5, '#E11D48');
  baseGrad.addColorStop(0.76, '#A61628');
  baseGrad.addColorStop(1, '#580B15');

  ctx.fillStyle = baseGrad;
  ctx.strokeStyle = 'rgba(255, 226, 125, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 156, topY + 14);
  ctx.lineTo(cx + 156, topY + 14);
  ctx.quadraticCurveTo(cx + 188, topY + 48, cx + 206, topY + 68);
  ctx.lineTo(cx - 206, topY + 68);
  ctx.quadraticCurveTo(cx - 188, topY + 48, cx - 156, topY + 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bottom golden rim trim
  ctx.fillStyle = collarGrad;
  ctx.beginPath();
  ctx.roundRect(cx - 216, topY + 65, 432, 11, 5.5);
  ctx.fill();

  // Festive holly garlands on both flanks of pedestal
  drawHollyCluster(ctx, cx - 128, topY + 42, 1.05, 1);
  drawHollyCluster(ctx, cx + 128, topY + 42, 1.05, -1);

  // Engraved golden nameplate in pedestal center
  const plateGrad = ctx.createLinearGradient(cx - 88, topY + 26, cx + 88, topY + 56);
  plateGrad.addColorStop(0, '#D97706');
  plateGrad.addColorStop(0.5, '#FFF3B0');
  plateGrad.addColorStop(1, '#B45309');
  ctx.fillStyle = plateGrad;
  ctx.strokeStyle = '#FFFDF5';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cx - 88, topY + 26, 176, 28, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#4A120A';
  ctx.font = '800 12.5px "Fredoka", "Zen Maru Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MERRY CHRISTMAS', cx, topY + 40.5);
}

export function CelestialVortex({
  activePrize,
  eligibleParticipants,
  targetWinners,
  isSpinning,
  spinTrigger,
  celebrating,
  paused = false,
  onSpinRequest,
  onSpinComplete,
}: CelestialVortexProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nodesRef = useRef<OrbitNode[]>([]);
  const snowRef = useRef<SnowParticle[]>(createInitialSnowParticles());
  const starsRef = useRef<TwinkleStar[]>(createTwinkleStars());
  const trailRef = useRef<TrailSpark[]>([]);

  const spinStateRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    lastTick: number;
    shockwaveStart: number;
  }>({
    active: false,
    startTime: 0,
    duration: 3400,
    lastTick: 0,
    shockwaveStart: 0,
  });

  const onCompleteRef = useRef(onSpinComplete);
  onCompleteRef.current = onSpinComplete;
  const winnersRef = useRef(targetWinners);
  winnersRef.current = targetWinners;
  const celebratingRef = useRef(celebrating);
  celebratingRef.current = celebrating;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const wakeRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const list = eligibleParticipants.slice(0, 44);
    const n = Math.max(list.length, 1);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    nodesRef.current = list.map((participant, idx) => {
      const y = 1 - (idx / Math.max(n - 1, 1)) * 2;
      const phi = Math.acos(Math.max(-1, Math.min(1, y)));
      const theta = goldenAngle * idx;
      return {
        participant,
        theta,
        phi,
        radius: 158,
      };
    });
    wakeRenderRef.current?.();
  }, [eligibleParticipants]);

  // Depend strictly on spinTrigger to prevent ghost re-spins when winners commit
  useEffect(() => {
    if (spinTrigger === 0 || winnersRef.current.length === 0) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    spinStateRef.current = {
      active: true,
      startTime: performance.now(),
      duration: prefersReduced ? 650 : 3400,
      lastTick: 0,
      shockwaveStart: 0,
    };
    wakeRenderRef.current?.();
  }, [spinTrigger]);

  useEffect(() => {
    if (!paused) {
      wakeRenderRef.current?.();
    }
  }, [celebrating, paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let running = false;
    let rotY = 0;
    let rotOuter = 0;
    let rotInner = 0;
    let sleighPhase = 0.25;
    let lastPaint = 0;

    const renderFrame = (now: number) => {
      const spin = spinStateRef.current;
      if (pausedRef.current && !spin.active) {
        running = false;
        return;
      }
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      // Throttle idle framerate gently on CPU-bound headless browsers while staying silky during spin
      if (!spin.active && !prefersReduced && now - lastPaint < 36 && lastPaint !== 0) {
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }
      const dt = lastPaint === 0 ? 16 : Math.min(48, Math.max(8, now - lastPaint));
      lastPaint = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== CANVAS_W * dpr || canvas.height !== CANVAS_H * dpr) {
        canvas.width = CANVAS_W * dpr;
        canvas.height = CANVAS_H * dpr;
      }

      let speed = 0.011;
      let energy = celebratingRef.current ? 0.68 : 0.16;
      let converge = 0;
      let shakeX = 0;
      let shakeY = 0;

      if (spin.active) {
        const t = Math.min(1, (now - spin.startTime) / spin.duration);
        const surge = Math.sin(t * Math.PI);
        speed = 0.014 + Math.pow(surge, 1.35) * 0.19;
        energy = 0.25 + surge * 0.75;
        converge = t > 0.7 ? (t - 0.7) / 0.3 : 0;

        // Playful magical crystal vibration during peak blizzard vortex
        const shakeMag = surge * 3.8 * (1 - converge * 0.75);
        shakeX = Math.sin(now * 0.055) * shakeMag;
        shakeY = Math.cos(now * 0.048) * shakeMag * 0.7;

        const tickInterval = 115 - surge * 55;
        if (now - spin.lastTick > tickInterval && t < 0.93) {
          spin.lastTick = now;
          soundEngine.playWheelTick(surge);
        }

        if (t >= 1) {
          spin.active = false;
          spin.shockwaveStart = now;
          soundEngine.playReelLock(2);
          onCompleteRef.current();
        }
      }

      const stepScale = dt / 16.67;
      if (!prefersReduced || spin.active) {
        rotY += speed * stepScale;
        rotOuter += (0.0045 + energy * 0.028) * stepScale;
        rotInner -= (0.007 + energy * 0.036) * stepScale;
        sleighPhase += (0.0085 + energy * 0.028) * stepScale;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      // --- Layer 1: Outer Enchanted Christmas Aura behind the Snowglobe ---
      const outerHalo = ctx.createRadialGradient(
        GLOBE_CX,
        GLOBE_CY,
        GLOBE_R * 0.62,
        GLOBE_CX,
        GLOBE_CY,
        GLOBE_R + 74
      );
      outerHalo.addColorStop(
        0,
        celebratingRef.current
          ? 'rgba(255, 224, 125, 0.42)'
          : `rgba(34, 197, 94, ${0.18 + energy * 0.22})`
      );
      outerHalo.addColorStop(
        0.55,
        `rgba(220, 38, 38, ${0.14 + energy * 0.26})`
      );
      outerHalo.addColorStop(1, 'rgba(6, 26, 19, 0)');
      ctx.fillStyle = outerHalo;
      ctx.beginPath();
      ctx.arc(GLOBE_CX, GLOBE_CY, GLOBE_R + 74, 0, Math.PI * 2);
      ctx.fill();

      // Decorative exterior floating golden stars flanking the crystal sphere
      const extStars = [
        [GLOBE_CX - 266, 148, 8],
        [GLOBE_CX + 266, 144, 8],
        [GLOBE_CX - 284, 280, 6],
        [GLOBE_CX + 284, 276, 6],
        [GLOBE_CX - 248, 392, 7],
        [GLOBE_CX + 248, 388, 7],
      ];
      for (let i = 0; i < extStars.length; i++) {
        const [sx, sy, sr] = extStars[i];
        const pulse = 0.55 + 0.45 * Math.sin(now * 0.003 + i * 1.3);
        drawFourPointStar(
          ctx,
          sx,
          sy,
          sr * (0.85 + energy * 0.35),
          i % 2 === 0 ? '#FFE27D' : '#FFFDF5',
          pulse
        );
      }

      // Apply subtle magical snowglobe shake only to the crystal dome & pedestal
      ctx.save();
      ctx.translate(shakeX, shakeY);

      // --- Layer 2: Crystal Snowglobe Clipped Interior ---
      ctx.save();
      ctx.beginPath();
      ctx.arc(GLOBE_CX, GLOBE_CY, GLOBE_R, 0, Math.PI * 2);
      ctx.clip();

      // Deep pine-emerald & crimson-gold winter wonderland sky gradient
      const skyGrad = ctx.createRadialGradient(
        GLOBE_CX,
        GLOBE_CY - 38,
        18,
        GLOBE_CX,
        GLOBE_CY,
        GLOBE_R + 18
      );
      skyGrad.addColorStop(
        0,
        celebratingRef.current
          ? '#3F1D26'
          : energy > 0.5
            ? '#1E4634'
            : '#113A2A'
      );
      skyGrad.addColorStop(0.55, '#09261B');
      skyGrad.addColorStop(1, '#04140E');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(
        GLOBE_CX - GLOBE_R - 4,
        GLOBE_CY - GLOBE_R - 4,
        GLOBE_R * 2 + 8,
        GLOBE_R * 2 + 8
      );

      // Warm Christmas Aurora Ribbons sweeping through the upper sky
      const auroraGrad = ctx.createLinearGradient(
        GLOBE_CX - 200,
        GLOBE_CY - 170,
        GLOBE_CX + 200,
        GLOBE_CY - 40
      );
      auroraGrad.addColorStop(0, 'rgba(34, 197, 94, 0)');
      auroraGrad.addColorStop(0.28, `rgba(52, 211, 153, ${0.18 + energy * 0.24})`);
      auroraGrad.addColorStop(0.55, `rgba(255, 224, 125, ${0.16 + energy * 0.28})`);
      auroraGrad.addColorStop(0.8, `rgba(244, 63, 94, ${0.16 + energy * 0.26})`);
      auroraGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = auroraGrad;
      ctx.beginPath();
      ctx.ellipse(
        GLOBE_CX,
        GLOBE_CY - 96,
        220,
        64,
        Math.sin(now * 0.0007) * 0.14,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Twinkling interior winter stars
      for (const star of starsRef.current) {
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(now * 0.0022 + star.phase));
        drawFourPointStar(ctx, star.x, star.y, star.size, '#FFF5CC', twinkle);
      }

      // Radiant Core Christmas Glow behind the Magic Spell Circle
      const coreR = celebratingRef.current ? 185 : 132 + energy * 62;
      const coreGrad = ctx.createRadialGradient(
        GLOBE_CX,
        GLOBE_CY - 10,
        6,
        GLOBE_CX,
        GLOBE_CY - 10,
        coreR
      );
      coreGrad.addColorStop(
        0,
        celebratingRef.current
          ? 'rgba(255, 236, 165, 0.56)'
          : `rgba(255, 224, 125, ${0.22 + energy * 0.38})`
      );
      coreGrad.addColorStop(
        0.52,
        `rgba(220, 38, 38, ${0.1 + energy * 0.22})`
      );
      coreGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(GLOBE_CX, GLOBE_CY - 10, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Counter-Rotating Sacred Snowflake Magic Spell Circles
      drawSnowflakeMagicCircle(
        ctx,
        GLOBE_CX,
        GLOBE_CY - 8,
        rotOuter,
        rotInner,
        energy,
        celebratingRef.current
      );

      // Tilted 3D Stardust Orbits with Glowing Star-Orbs
      ctx.save();
      ctx.translate(GLOBE_CX, GLOBE_CY - 8);
      ctx.strokeStyle = `rgba(255, 226, 125, ${0.32 + energy * 0.42})`;
      ctx.lineWidth = 1.6;
      const tilt1 = 0.24 + Math.sin(now * 0.0008) * 0.08;
      ctx.beginPath();
      ctx.ellipse(0, 0, 214, 72, tilt1, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(52, 211, 153, ${0.32 + energy * 0.38})`;
      const tilt2 = -0.26 - Math.cos(now * 0.0007) * 0.08;
      ctx.beginPath();
      ctx.ellipse(0, 0, 188, 92, tilt2, 0, Math.PI * 2);
      ctx.stroke();

      // Orbiting holiday star-orbs
      const orbA1 = rotOuter * 2.2;
      const ox1 = Math.cos(orbA1) * 214;
      const oy1 = Math.sin(orbA1) * 72;
      const rx1 = ox1 * Math.cos(tilt1) - oy1 * Math.sin(tilt1);
      const ry1 = ox1 * Math.sin(tilt1) + oy1 * Math.cos(tilt1);
      drawFourPointStar(ctx, rx1, ry1, 10 + energy * 5, '#FFE27D', 0.95);

      const orbA2 = rotInner * 2.4;
      const ox2 = Math.cos(orbA2) * 188;
      const oy2 = Math.sin(orbA2) * 92;
      const rx2 = ox2 * Math.cos(tilt2) - oy2 * Math.sin(tilt2);
      const ry2 = ox2 * Math.sin(tilt2) + oy2 * Math.cos(tilt2);
      drawFourPointStar(ctx, rx2, ry2, 9 + energy * 4, '#FB7185', 0.92);
      ctx.restore();

      // --- Animated Santa's Sleigh & Glowing-Nosed Reindeer flying across the sky ---
      const sleighX = GLOBE_CX + Math.sin(sleighPhase) * 145;
      const sleighY = GLOBE_CY - 122 + Math.sin(sleighPhase * 2) * 24;
      const vxSleigh = Math.cos(sleighPhase) * 145;
      const vySleigh = Math.cos(sleighPhase * 2) * 48;
      const facingLeft = vxSleigh < 0;
      const rawHeading = Math.atan2(vySleigh, Math.abs(vxSleigh)) * 0.36;

      // Spawn shimmering golden stardust sparks behind Santa's sleigh
      if (!prefersReduced || spin.active) {
        trailRef.current.push({
          x: sleighX + (facingLeft ? 28 : -28),
          y: sleighY + 6 + (Math.random() - 0.5) * 6,
          vx: (facingLeft ? 0.6 : -0.6) + (Math.random() - 0.5) * 0.4,
          vy: 0.2 + Math.random() * 0.45,
          life: 0,
          maxLife: 24 + Math.random() * 18,
          size: 1.8 + Math.random() * 2.4,
          color: Math.random() > 0.35 ? '#FFE27D' : '#FFFDF5',
        });
        if (trailRef.current.length > 44) {
          trailRef.current.splice(0, trailRef.current.length - 44);
        }
      }

      // Draw & update sleigh stardust trail
      for (let i = trailRef.current.length - 1; i >= 0; i--) {
        const sp = trailRef.current[i];
        sp.life += stepScale;
        sp.x += sp.vx * stepScale;
        sp.y += sp.vy * stepScale;
        if (sp.life >= sp.maxLife) {
          trailRef.current.splice(i, 1);
          continue;
        }
        const a = 1 - sp.life / sp.maxLife;
        drawFourPointStar(ctx, sp.x, sp.y, sp.size * (0.7 + a * 0.6), sp.color, a * 0.9);
      }

      ctx.save();
      ctx.translate(sleighX, sleighY);
      if (facingLeft) ctx.scale(-1, 1);
      drawSantaSleighAndReindeer(
        ctx,
        0,
        0,
        rawHeading,
        1.12,
        Math.sin(now * 0.01) * 2.4
      );
      ctx.restore();

      // --- Miniature Glowing Gingerbread Candy House, Stockings & Pine Trees ---
      drawMiniatureChristmasVillage(ctx, now, energy);

      // --- Swirling Internal Blizzard Snowflakes ---
      for (const flake of snowRef.current) {
        if (!prefersReduced || spin.active) {
          flake.angle += (0.008 + energy * 0.055) * flake.speed * stepScale;
          flake.yOffset += (0.42 - energy * 1.15) * flake.speed * stepScale;
          if (flake.yOffset > 185) flake.yOffset = -195;
          if (flake.yOffset < -205) flake.yOffset = 175;
        }
        const swirlR = flake.radius * (1 - converge * 0.25);
        const fx = GLOBE_CX + Math.cos(flake.angle) * swirlR;
        const fy = GLOBE_CY + flake.yOffset + Math.sin(flake.angle * 2) * 8;
        ctx.fillStyle = flake.tint;
        ctx.globalAlpha = 0.45 + 0.45 * Math.sin(now * 0.003 + flake.phase);
        ctx.beginPath();
        ctx.arc(fx, fy, flake.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // --- 3D Fibonacci Sphere of Participant Name Plaques ---
      const winnerIds = new Set(winnersRef.current.map((w) => w.id));
      const projected = nodesRef.current.map((node) => {
        const theta = node.theta + rotY;
        const helicalLift = spin.active ? Math.sin(theta * 2 + now * 0.006) * 14 * energy : 0;
        const r = node.radius * (1 - converge * 0.22);
        const x3 = r * Math.sin(node.phi) * Math.cos(theta) * 1.16;
        const y3 = r * Math.cos(node.phi) * 0.76 + helicalLift;
        const z3 = r * Math.sin(node.phi) * Math.sin(theta);

        const fov = 420;
        const scale = fov / (fov + z3 + 185);
        return {
          participant: node.participant,
          x: GLOBE_CX + x3 * scale,
          y: GLOBE_CY - 16 + y3 * scale,
          z: z3,
          scale,
          isWinner: winnerIds.has(node.participant.id),
        };
      });

      projected.sort((a, b) => b.z - a.z);

      // Draw golden energy tether beams from central star to bright plaques during active surge
      if (spin.active && energy > 0.35) {
        ctx.save();
        ctx.lineWidth = 1.2;
        for (let i = 0; i < projected.length; i += 3) {
          const item = projected[i];
          if (item.z > 20) continue;
          ctx.strokeStyle =
            i % 2 === 0
              ? `rgba(255, 224, 125, ${0.22 * energy})`
              : `rgba(251, 113, 133, ${0.22 * energy})`;
          ctx.beginPath();
          ctx.moveTo(GLOBE_CX, GLOBE_CY - 12);
          ctx.lineTo(item.x, item.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      for (const item of projected) {
        const highlight =
          (celebratingRef.current || converge > 0.45) && item.isWinner;
        const alpha = highlight
          ? 1
          : Math.max(0.28, Math.min(0.96, (item.scale - 0.46) * 1.65));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(item.x, item.y);

        const fontSize = Math.round((highlight ? 16.5 : 13) * item.scale);
        ctx.font = `700 ${Math.max(10, fontSize)}px "Zen Maru Gothic", sans-serif`;
        const textWidth = ctx.measureText(item.participant.name).width;
        const boxW = textWidth + 22 * item.scale;
        const boxH = (highlight ? 32 : 25) * item.scale;

        if (highlight) {
          // Concentric warm gold halo without shadowBlur
          ctx.strokeStyle = 'rgba(255, 224, 125, 0.48)';
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.roundRect(-boxW / 2 - 2, -boxH / 2 - 2, boxW + 4, boxH + 4, 12);
          ctx.stroke();
        }

        ctx.fillStyle = highlight
          ? 'rgba(220, 38, 38, 0.96)'
          : 'rgba(10, 46, 33, 0.88)';
        ctx.strokeStyle = highlight
          ? '#FFF3C4'
          : 'rgba(255, 224, 125, 0.48)';
        ctx.lineWidth = highlight ? 2 : 1.2;

        ctx.beginPath();
        ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 10);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = highlight ? '#FFFDF7' : '#ECFDF5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.participant.name, 0, 1);

        ctx.restore();
      }

      // Expanding Golden Shockwave Ring upon winner lock-in!
      if (spin.shockwaveStart > 0) {
        const swElapsed = now - spin.shockwaveStart;
        if (swElapsed < 900) {
          const p = swElapsed / 900;
          ctx.save();
          ctx.strokeStyle = `rgba(255, 234, 145, ${0.85 * (1 - p)})`;
          ctx.lineWidth = 8 * (1 - p) + 1.5;
          ctx.beginPath();
          ctx.arc(GLOBE_CX, GLOBE_CY - 8, 28 + p * 230, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else {
          spin.shockwaveStart = 0;
        }
      }

      // --- Layer 3: Pixar Crystal Glass Dome Specular Sheen & Rim ---
      // Curved glossy highlight crescent (top-left glass reflection)
      const sheenGrad = ctx.createLinearGradient(
        GLOBE_CX - 180,
        GLOBE_CY - 190,
        GLOBE_CX - 30,
        GLOBE_CY - 55
      );
      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
      sheenGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.08)');
      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheenGrad;
      ctx.beginPath();
      ctx.ellipse(GLOBE_CX - 102, GLOBE_CY - 122, 92, 42, -0.68, 0, Math.PI * 2);
      ctx.fill();

      // Secondary small right-top specular catchlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.ellipse(GLOBE_CX + 132, GLOBE_CY - 118, 28, 12, 0.62, 0, Math.PI * 2);
      ctx.fill();

      // Inner crystal rim refraction shadow
      const rimGrad = ctx.createRadialGradient(
        GLOBE_CX,
        GLOBE_CY,
        GLOBE_R - 22,
        GLOBE_CX,
        GLOBE_CY,
        GLOBE_R
      );
      rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      rimGrad.addColorStop(0.7, 'rgba(255, 224, 125, 0.12)');
      rimGrad.addColorStop(1, 'rgba(255, 248, 220, 0.42)');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(GLOBE_CX, GLOBE_CY, GLOBE_R, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore(); // End clip

      // Crisp golden-crystal exterior border ring
      ctx.strokeStyle = celebratingRef.current
        ? 'rgba(255, 236, 153, 0.92)'
        : 'rgba(255, 224, 125, 0.62)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(GLOBE_CX, GLOBE_CY, GLOBE_R, 0, Math.PI * 2);
      ctx.stroke();

      // --- Layer 4: Ornate Crimson & Gold Pedestal Base ---
      drawOrnateSnowglobePedestal(ctx, GLOBE_CX, GLOBE_CY + GLOBE_R - 20);

      // Glass rim sparkle stars
      drawFourPointStar(
        ctx,
        GLOBE_CX - 166,
        GLOBE_CY - 162,
        13,
        '#FFFDF5',
        0.72 + 0.28 * Math.sin(now * 0.004)
      );
      drawFourPointStar(
        ctx,
        GLOBE_CX + 178,
        GLOBE_CY - 148,
        10,
        '#FFE27D',
        0.65 + 0.35 * Math.cos(now * 0.0036)
      );

      ctx.restore(); // End shake
      ctx.restore(); // End dpr scale

      if (prefersReduced && !spin.active && spin.shockwaveStart === 0) {
        running = false;
        return;
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (running) return;
      running = true;
      rafId = window.requestAnimationFrame(renderFrame);
    };

    wakeRenderRef.current = () => {
      if (!running) {
        startLoop();
      }
    };

    startLoop();

    return () => {
      running = false;
      wakeRenderRef.current = null;
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className="mx-auto w-full max-w-4xl"
      data-testid="celestial-vortex-stage"
      data-spinning={isSpinning ? 'true' : 'false'}
    >
      <div className="gala-surface relative overflow-hidden rounded-3xl px-4 pb-3 pt-3.5 sm:px-5 sm:pb-4 sm:pt-4">
        {/* Festive Christmas Candy-Cane & Holly Top Trim Ribbon */}
        <div
          aria-hidden="true"
          className="candy-ribbon-bar pointer-events-none absolute inset-x-0 top-0 h-2 opacity-90"
        />

        {/* Decorative Corner Christmas Stockings & Holly Garland */}
        <svg
          aria-hidden="true"
          viewBox="0 0 96 64"
          className="pointer-events-none absolute left-2 top-3 h-12 w-18 opacity-95 hidden sm:block"
        >
          {/* Holly leaves */}
          <path d="M12 12 C22 4, 34 8, 42 18 C32 22, 20 20, 12 12 Z" fill="#16A34A" />
          <path d="M40 16 C52 6, 66 8, 76 16 C64 22, 50 22, 40 16 Z" fill="#15803D" />
          <circle cx="38" cy="17" r="4" fill="#E11D48" />
          <circle cx="44" cy="20" r="3.6" fill="#DC2626" />
          <circle cx="33" cy="21" r="3.4" fill="#F43F5E" />
          {/* Cute hanging red Christmas stocking */}
          <g transform="translate(22, 22) rotate(8)">
            <rect x="-7" y="0" width="14" height="22" rx="4" fill="#DC2626" />
            <ellipse cx="4" cy="22" rx="10" ry="6" fill="#DC2626" />
            <rect x="-7" y="9" width="14" height="4" fill="#16A34A" />
            <rect x="-8.5" y="-3" width="17" height="6" rx="3" fill="#FFFDF7" />
          </g>
        </svg>

        <svg
          aria-hidden="true"
          viewBox="0 0 96 64"
          className="pointer-events-none absolute right-2 top-3 h-12 w-18 opacity-95 hidden sm:block"
        >
          {/* Holly leaves */}
          <path d="M84 12 C74 4, 62 8, 54 18 C64 22, 76 20, 84 12 Z" fill="#16A34A" />
          <path d="M56 16 C44 6, 30 8, 20 16 C32 22, 46 22, 56 16 Z" fill="#15803D" />
          <circle cx="58" cy="17" r="4" fill="#E11D48" />
          <circle cx="52" cy="20" r="3.6" fill="#DC2626" />
          <circle cx="63" cy="21" r="3.4" fill="#F43F5E" />
          {/* Cute hanging green Christmas stocking */}
          <g transform="translate(74, 22) rotate(-8)">
            <rect x="-7" y="0" width="14" height="22" rx="4" fill="#16A34A" />
            <ellipse cx="-4" cy="22" rx="10" ry="6" fill="#16A34A" />
            <rect x="-7" y="9" width="14" height="4" fill="#DC2626" />
            <rect x="-8.5" y="-3" width="17" height="6" rx="3" fill="#FFFDF7" />
          </g>
        </svg>

        {/* Stage Info Header */}
        <div className="mb-1.5 flex items-center justify-between px-2 pt-2 sm:px-14">
          <div className="flex items-center gap-2 text-xs font-bold text-[#FFE07D]">
            <span>水晶雪球魔法陣</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#FFFDF7]">
              {activePrize ? `${activePrize.tier} ${activePrize.name}` : '待選獎項'}
            </span>
          </div>
          <span className="font-mono-num text-xs text-[#C6E4D4]">
            雪球候選 {eligibleParticipants.length} 位
          </span>
        </div>

        {/* Interactive Crystal Snowglobe Canvas */}
        <div className="relative flex items-center justify-center">
          <canvas
            ref={canvasRef}
            data-testid="vortex-canvas"
            role="button"
            tabIndex={0}
            aria-label="點擊聖誕水晶雪球魔法陣啟動抽獎"
            onClick={() => {
              if (!isSpinning) onSpinRequest?.();
            }}
            onKeyDown={(e) => {
              if (!isSpinning && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onSpinRequest?.();
              }
            }}
            className={`h-auto w-full max-w-[730px] select-none rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFE07D] ${
              isSpinning ? 'cursor-wait' : 'cursor-pointer'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
