import { useEffect, useRef, useState } from 'react';
import { DRAW_DURATION_MS, REDUCED_MOTION_DURATION_MS } from '../stage3d/drawTimeline';
import { SnowglobeScene, type StageHit } from '../stage3d/SnowglobeScene';
import { Participant } from '../types/lottery';
import { soundEngine } from '../utils/soundEngine';

interface SnowglobeStageProps {
  eligibleParticipants: Participant[];
  targetWinners: Participant[];
  isSpinning: boolean;
  spinTrigger: number;
  celebrating: boolean;
  /** Camera stays close on the globe; the host hides its 2D UI meanwhile. */
  immersive: boolean;
  /** Pixels of the right edge covered by HUD; the globe is centred in the rest. */
  insetRight?: number;
  /** The globe was clicked from the wide shot. */
  onGlobeSelect: () => void;
  /** The pedestal plaque was clicked while immersive: draw, or put the winners away. */
  onAdvance: () => void;
  /** What pressing the pedestal's draw button will do, written on it. */
  buttonLabel: string;
  /** Revealed winners marked as not present, by participant id. */
  absentIds: ReadonlySet<string>;
  /** A revealed winner's name was clicked. */
  onWinnerToggle: (participantId: string) => void;
  /** Somewhere off the globe was clicked while immersive. */
  onLeave: () => void;
  onSpinComplete: () => void;
}

type StageStatus = 'loading' | 'ready' | 'unavailable';

const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function SnowglobeStage({
  eligibleParticipants,
  targetWinners,
  isSpinning,
  spinTrigger,
  celebrating,
  immersive,
  insetRight = 0,
  onGlobeSelect,
  buttonLabel,
  absentIds,
  onWinnerToggle,
  onAdvance,
  onLeave,
  onSpinComplete,
}: SnowglobeStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<SnowglobeScene | null>(null);
  const [status, setStatus] = useState<StageStatus>('loading');
  const [hover, setHover] = useState<StageHit>(null);

  // The scene outlives renders; it reads the latest props through this ref.
  const latest = useRef({
    eligibleParticipants,
    targetWinners,
    onSpinComplete,
    onWinnerToggle,
    insetRight,
    immersive,
    buttonLabel,
  });
  latest.current = {
    eligibleParticipants,
    targetWinners,
    onSpinComplete,
    onWinnerToggle,
    insetRight,
    immersive,
    buttonLabel,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const labels = labelsRef.current;
    if (!canvas || !labels) return;

    let scene: SnowglobeScene;
    try {
      scene = new SnowglobeScene(
        canvas,
        labels,
        {
          onReady: () => setStatus('ready'),
          onError: (error) => {
            console.error('[SnowglobeStage] failed to load the 3D stage', error);
            setStatus('unavailable');
          },
          onTick: (energy) => soundEngine.playWheelTick(energy),
          onComplete: () => {
            soundEngine.playReelLock(2);
            latest.current.onSpinComplete();
          },
          onWinnerToggle: (id) => latest.current.onWinnerToggle(id),
        },
        prefersReducedMotion(),
      );
    } catch (error) {
      // No WebGL: the draw itself must still work, just without the show.
      console.error('[SnowglobeStage] WebGL is unavailable', error);
      setStatus('unavailable');
      return;
    }
    sceneRef.current = scene;
    scene.setParticipants(latest.current.eligibleParticipants);
    scene.setImmersive(latest.current.immersive);
    scene.setButtonLabel(latest.current.buttonLabel);

    const observer = new ResizeObserver(([entry]) => {
      scene.resize(entry.contentRect.width, entry.contentRect.height, latest.current.insetRight);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) sceneRef.current?.resize(canvas.clientWidth, canvas.clientHeight, insetRight);
  }, [insetRight]);

  useEffect(() => {
    sceneRef.current?.setParticipants(eligibleParticipants);
  }, [eligibleParticipants]);

  useEffect(() => {
    if (!celebrating) sceneRef.current?.endReveal();
  }, [celebrating]);

  useEffect(() => {
    sceneRef.current?.setImmersive(immersive);
  }, [immersive]);

  useEffect(() => {
    sceneRef.current?.setButtonLabel(buttonLabel);
  }, [buttonLabel]);

  useEffect(() => {
    sceneRef.current?.setAbsent(absentIds);
  }, [absentIds]);

  // Only a new trigger starts a draw: coming back to the stage must not replay the last one.
  const handledSpin = useRef(spinTrigger);
  useEffect(() => {
    if (spinTrigger === handledSpin.current) return;
    handledSpin.current = spinTrigger;
    const duration = prefersReducedMotion() ? REDUCED_MOTION_DURATION_MS : DRAW_DURATION_MS;
    const scene = sceneRef.current;
    if (scene) {
      scene.startDraw(latest.current.eligibleParticipants, latest.current.targetWinners, duration);
      return;
    }
    const timer = window.setTimeout(
      () => latest.current.onSpinComplete(),
      REDUCED_MOTION_DURATION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [spinTrigger]);

  return (
    <div
      className="pointer-events-auto fixed inset-0 -z-10 bg-[#070504]"
      data-testid="snowglobe-stage"
      data-spinning={isSpinning ? 'true' : 'false'}
      data-status={status}
    >
      {/* Blender-authored Christmas table rendered with three.js, edge to edge */}
      <canvas
        ref={canvasRef}
        data-testid="snowglobe-canvas"
        role="button"
        tabIndex={0}
        aria-label={immersive ? '點擊底座金牌抽獎，點擊水晶球以外返回' : '點擊星光水晶球放大舞台'}
        onPointerDown={(e) => {
          if (
            immersive &&
            !isSpinning &&
            sceneRef.current?.hitTest(e.clientX, e.clientY) === 'plaque'
          ) {
            sceneRef.current.setButtonHeld(true);
            // Captured, so the release always arrives and the cap never sticks down.
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerUp={() => sceneRef.current?.setButtonHeld(false)}
        onPointerCancel={() => sceneRef.current?.setButtonHeld(false)}
        onPointerMove={(e) => {
          const scene = sceneRef.current;
          if (!scene) return;
          setHover(scene.hitTest(e.clientX, e.clientY));
        }}
        onClick={(e) => {
          const scene = sceneRef.current;
          if (!scene) return;
          const hit = scene.hitTest(e.clientX, e.clientY);
          if (!immersive) {
            if (hit) onGlobeSelect();
          } else if (hit === 'plaque') onAdvance();
          else if (!hit && !isSpinning) onLeave();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          if (immersive) onAdvance();
          else onGlobeSelect();
        }}
        className={`block h-full w-full select-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[#FFE07D] ${
          isSpinning
            ? 'cursor-wait'
            : (immersive ? hover === 'plaque' : hover)
              ? 'cursor-pointer'
              : 'cursor-default'
        }`}
      />
      {/* Revealed winners' names as HTML, kept sharp whatever the 3D render resolution */}
      <div ref={labelsRef} className="stage-winners pointer-events-none absolute inset-0" />
      {status !== 'ready' && (
        <p
          role="status"
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-bold text-[#C6E4D4]"
        >
          {status === 'loading'
            ? '星光水晶球準備中…'
            : '此裝置無法顯示 3D 場景，抽獎功能仍可正常使用'}
        </p>
      )}
    </div>
  );
}
