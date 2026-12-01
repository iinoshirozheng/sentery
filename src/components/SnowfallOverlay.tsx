import { useMemo } from 'react';

interface FlakeSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  opacity: number;
  isGoldMote: boolean;
}

/**
 * Pure CSS compositor-only gentle winter snowfall overlay.
 * Zero requestAnimationFrame overhead; respects prefers-reduced-motion.
 */
export function SnowfallOverlay() {
  const flakes = useMemo<FlakeSpec[]>(() => {
    const items: FlakeSpec[] = [];
    for (let i = 0; i < 28; i++) {
      // Deterministic pleasant distribution across the viewport
      const seed = (i * 37 + 13) % 100;
      items.push({
        id: i,
        leftPct: (i * 3.6 + (seed % 7) * 0.4) % 98,
        sizePx: 3 + (i % 4) * 1.6,
        durationSec: 11 + (i % 7) * 2.4,
        delaySec: -((i * 1.7) % 16),
        opacity: 0.25 + (i % 5) * 0.12,
        isGoldMote: i % 5 === 0,
      });
    }
    return items;
  }, []);

  return (
    <div
      aria-hidden="true"
      data-testid="snowfall-overlay"
      className="pointer-events-none fixed inset-0 z-[5] overflow-hidden"
    >
      {flakes.map((f) => (
        <span
          key={f.id}
          className="christmas-flake absolute -top-4 rounded-full"
          style={{
            left: `${f.leftPct}%`,
            width: `${f.sizePx}px`,
            height: `${f.sizePx}px`,
            opacity: f.opacity,
            backgroundColor: f.isGoldMote ? '#F7DC8C' : '#F4FAFF',
            boxShadow: f.isGoldMote
              ? '0 0 8px rgba(247, 220, 140, 0.7)'
              : '0 0 6px rgba(240, 249, 255, 0.55)',
            animationDuration: `${f.durationSec}s`,
            animationDelay: `${f.delaySec}s`,
          }}
        />
      ))}
    </div>
  );
}
