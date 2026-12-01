import { useEffect, useRef, useState } from 'react';

interface FireworksCanvasProps {
  active: boolean;
  burstKey: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  color: string;
  rotation: number;
  vRot: number;
  tilt: number;
  vTilt: number;
  shape: 'ribbon' | 'circle' | 'diamond';
  life: number;
  maxLife: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  decay: number;
}

// Classic Christmas Green, Candy Red & Starlight Gold Confetti Palette
const CONFETTI_PALETTE = [
  '#DC2626', // Santa Sleigh Red
  '#FF3B4E', // Candy Cane Cherry
  '#16A34A', // Holly Pine Green
  '#34D399', // Mint Pine Sparkle
  '#FFE27D', // Starlight Gold
  '#F59E0B', // Gingerbread Gold
  '#FFFDF5', // Fluffy Snow White
  '#FB7185', // Sugar Berry Glow
];

export function FireworksCanvas({ active, burstKey }: FireworksCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiRef = useRef<ConfettiPiece[]>([]);
  const sparksRef = useRef<SparkParticle[]>([]);
  const rafRef = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);

  const syncCanvasSize = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetW = window.innerWidth;
    const targetH = window.innerHeight;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${targetW}px`;
      canvas.style.height = `${targetH}px`;
    }
  };

  const startLoop = () => {
    if (rafRef.current !== null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    syncCanvasSize();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastFrameTime = 0;

    const animate = (now: number) => {
      if (
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ) {
        confettiRef.current = [];
        sparksRef.current = [];
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        rafRef.current = null;
        setVisible(false);
        return;
      }

      if (now - lastFrameTime < 30 && lastFrameTime !== 0) {
        rafRef.current = window.requestAnimationFrame(animate);
        return;
      }
      lastFrameTime = now;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const sparks = sparksRef.current;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx * 1.4;
        s.y += s.vy * 1.4;
        s.vx *= 0.94;
        s.vy = s.vy * 0.94 + 0.14;
        s.alpha -= s.decay * 1.4;
        if (s.alpha <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      const confetti = confettiRef.current;
      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i];
        c.life += 1;
        c.x += c.vx * 1.35 + Math.sin(c.tilt) * 1.4;
        c.y += c.vy * 1.35;
        c.vx *= 0.975;
        c.vy = Math.min(c.vy + 0.34, 7.5);
        c.rotation += c.vRot * 1.3;
        c.tilt += c.vTilt * 1.3;

        if (c.life > c.maxLife || c.y > h + 40) {
          confetti.splice(i, 1);
          continue;
        }

        const fadeRatio =
          c.life > c.maxLife - 25 ? (c.maxLife - c.life) / 25 : 1;
        const scaleY = Math.cos(c.tilt);

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, fadeRatio));
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rotation);
        ctx.scale(1, Math.max(0.2, Math.abs(scaleY)));
        ctx.fillStyle = c.color;
        ctx.strokeStyle = c.color;

        if (c.shape === 'circle') {
          const r = c.width * 0.56;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let ray = 0; ray < 3; ray++) {
            const a = (Math.PI / 3) * ray;
            ctx.moveTo(Math.cos(a) * -r, Math.sin(a) * -r);
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.stroke();
        } else if (c.shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(0, -c.height * 0.55);
          ctx.lineTo(c.width * 0.55, 0);
          ctx.lineTo(0, c.height * 0.55);
          ctx.lineTo(-c.width * 0.55, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height);
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      if (sparks.length > 0 || confetti.length > 0) {
        rafRef.current = window.requestAnimationFrame(animate);
      } else {
        rafRef.current = null;
        setVisible(false);
      }
    };

    rafRef.current = window.requestAnimationFrame(animate);
  };

  useEffect(() => {
    window.addEventListener('resize', syncCanvasSize);
    return () => {
      window.removeEventListener('resize', syncCanvasSize);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!active) {
      confettiRef.current = [];
      sparksRef.current = [];
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      setVisible(false);
      return;
    }
    if (burstKey === 0) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVisible(false);
      return;
    }

    setVisible(true);

    const w = window.innerWidth;
    const h = window.innerHeight;

    const spawnCannon = (
      originX: number,
      originY: number,
      angleBase: number,
      count: number
    ) => {
      for (let i = 0; i < count; i++) {
        const angle = angleBase + (Math.random() - 0.5) * 0.95;
        const speed = 9 + Math.random() * 14;
        const shapes: Array<'ribbon' | 'circle' | 'diamond'> = [
          'ribbon',
          'ribbon',
          'circle',
          'diamond',
        ];
        confettiRef.current.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 4,
          width: 7 + Math.random() * 8,
          height: 5 + Math.random() * 11,
          color:
            CONFETTI_PALETTE[
              Math.floor(Math.random() * CONFETTI_PALETTE.length)
            ],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.24,
          tilt: Math.random() * Math.PI,
          vTilt: 0.08 + Math.random() * 0.16,
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          life: 0,
          maxLife: 70 + Math.random() * 42,
        });
      }
      startLoop();
    };

    const spawnFirework = (cx: number, cy: number, count: number) => {
      const primaryColor =
        CONFETTI_PALETTE[Math.floor(Math.random() * CONFETTI_PALETTE.length)];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.12;
        const speed = 2.8 + Math.random() * 7.2;
        sparksRef.current.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 2 + Math.random() * 2.8,
          color: i % 3 === 0 ? '#FFFDF2' : primaryColor,
          alpha: 1,
          decay: 0.02 + Math.random() * 0.018,
        });
      }
      startLoop();
    };

    spawnCannon(w * 0.12, h * 0.82, -Math.PI * 0.34, 48);
    spawnCannon(w * 0.88, h * 0.82, -Math.PI * 0.66, 48);
    spawnCannon(w * 0.5, h * 0.45, -Math.PI * 0.5, 34);
    spawnFirework(w * 0.28, h * 0.26, 26);
    spawnFirework(w * 0.72, h * 0.24, 26);

    const t1 = window.setTimeout(() => {
      if (
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }
      spawnFirework(w * 0.5, h * 0.2, 28);
      spawnCannon(w * 0.2, h * 0.86, -Math.PI * 0.38, 28);
      spawnCannon(w * 0.8, h * 0.86, -Math.PI * 0.62, 28);
    }, 520);

    return () => {
      window.clearTimeout(t1);
    };
  }, [active, burstKey]);

  // Start the RAF loop once the canvas element is mounted in the DOM
  useEffect(() => {
    if (visible && (confettiRef.current.length > 0 || sparksRef.current.length > 0)) {
      startLoop();
    }
  }, [visible]);

  if (!visible) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="fireworks-canvas"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50"
    />
  );
}
