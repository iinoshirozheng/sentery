import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Maximize2, Minimize2, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { SnowglobeStage } from './components/SnowglobeStage';
import { FireworksCanvas } from './components/FireworksCanvas';
import { ParticipantManager } from './components/ParticipantManager';
import { PrizeManager } from './components/PrizeManager';
import { SnowfallOverlay } from './components/SnowfallOverlay';
import { WinnersHall } from './components/WinnersHall';
import {
  EMBLEM_ASSETS,
  INITIAL_PARTICIPANTS,
  INITIAL_PRIZES,
  STAGE_BACKDROP_SRC,
} from './data/seedData';
import {
  AppTab,
  DrawSettings,
  Participant,
  Prize,
  WinnerRecord,
} from './types/lottery';
import {
  DEFAULT_BATCH_DRAW_COUNT,
  createWinnerRecords,
  drawWinnersFromPool,
  uniqueByTicketNo,
  getAvailablePrizes,
  getEligibleParticipants,
  getPrizeRemainingCount,
  loadPersistedState,
  resolveBatchDrawCount,
  savePersistedState,
} from './utils/lotteryEngine';
import { soundEngine } from './utils/soundEngine';

const DEFAULT_SETTINGS: DrawSettings = {
  allowRepeatWinners: false,
  soundEnabled: true,
  batchCount: DEFAULT_BATCH_DRAW_COUNT,
};

/** The HUD docks to the right from Tailwind's `lg` up; narrower, it stacks below. */
const HUD_DOCKED = window.matchMedia('(min-width: 1024px)');
/** Dock width (w-80) plus its margins: the stage keeps the globe clear of it. */
const HUD_INSET_PX = 352;
const subscribeHudDocked = (onChange: () => void) => {
  HUD_DOCKED.addEventListener('change', onChange);
  return () => HUD_DOCKED.removeEventListener('change', onChange);
};

export default function App() {
  const initialState = useMemo(() => loadPersistedState(), []);

  const [activeTab, setActiveTab] = useState<AppTab>('stage');
  const [prizes, setPrizes] = useState<Prize[]>(
    initialState?.prizes && initialState.prizes.length > 0
      ? initialState.prizes
      : INITIAL_PRIZES
  );
  const [participants, setParticipants] = useState<Participant[]>(
    // An emptied list is a saved choice too; only a first visit gets the sample guests.
    initialState?.participants ?? INITIAL_PARTICIPANTS
  );
  const [winners, setWinners] = useState<WinnerRecord[]>(
    Array.isArray(initialState?.winners) ? initialState.winners : []
  );
  const [activePrizeId, setActivePrizeId] = useState<string>(
    initialState?.activePrizeId || INITIAL_PRIZES[0].id
  );
  const [settings, setSettings] = useState<DrawSettings>({
    ...DEFAULT_SETTINGS,
    ...(initialState?.settings || {}),
  });

  // Optional custom draw count text (empty gracefully defaults to 20)
  const [batchInputText, setBatchInputText] = useState<string>(
    String(initialState?.settings?.batchCount ?? DEFAULT_BATCH_DRAW_COUNT)
  );

  const effectiveBatchCount = useMemo(
    () => resolveBatchDrawCount(batchInputText, DEFAULT_BATCH_DRAW_COUNT, 100),
    [batchInputText]
  );

  // Live Snowglobe Magic Vortex ceremony state
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinTrigger, setSpinTrigger] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const [fireworksBurstKey, setFireworksBurstKey] = useState(0);
  const [stageNotice, setStageNotice] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Pending draw result held until snowglobe magic vortex finishes animating
  const [pendingPrize, setPendingPrize] = useState<Prize | null>(null);
  const [pendingWinners, setPendingWinners] = useState<WinnerRecord[]>([]);
  const [pendingParticipants, setPendingParticipants] = useState<Participant[]>([]);
  /** Revealed winners the host has clicked to mark as not present. */
  const [absentPicks, setAbsentPicks] = useState<ReadonlySet<string>>(new Set());
  /** The globe fills the page and every 2D control is hidden. */
  const [immersive, setImmersive] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    soundEngine.setEnabled(settings.soundEnabled);
  }, [settings.soundEnabled]);

  useEffect(() => {
    setSettings((prev) =>
      prev.batchCount === effectiveBatchCount
        ? prev
        : { ...prev, batchCount: effectiveBatchCount }
    );
  }, [effectiveBatchCount]);

  useEffect(() => {
    savePersistedState({
      prizes,
      participants,
      winners,
      activePrizeId,
      drawMode: 'vortex',
      settings: { ...settings, batchCount: effectiveBatchCount },
    });
  }, [
    prizes,
    participants,
    winners,
    activePrizeId,
    settings,
    effectiveBatchCount,
  ]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const remainingMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const prize of prizes) {
      map[prize.id] = getPrizeRemainingCount(prize, winners);
    }
    return map;
  }, [prizes, winners]);

  const activePrize = useMemo(() => {
    return prizes.find((p) => p.id === activePrizeId) || prizes[0] || null;
  }, [prizes, activePrizeId]);

  const eligibleParticipants = useMemo(
    () =>
      getEligibleParticipants(
        participants,
        winners,
        settings.allowRepeatWinners
      ),
    [participants, winners, settings.allowRepeatWinners]
  );
  // The pool above holds one row per ticket; the stage shows each person once.
  const eligiblePeople = useMemo(
    () => uniqueByTicketNo(eligibleParticipants),
    [eligibleParticipants]
  );

  const availablePrizes = useMemo(
    () => getAvailablePrizes(prizes, winners),
    [prizes, winners]
  );

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        setActiveTab('stage');
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  const handleSelectBatchPreset = (count: number) => {
    setBatchInputText(String(count));
  };

  const handleStartDraw = useCallback(() => {
    if (isSpinning) return;
    setStageNotice('');
    setCelebrating(false);
    setAbsentPicks(new Set());

    if (eligibleParticipants.length === 0) {
      setStageNotice('所有貴賓皆已中獎，請於「名單管理」新增貴賓或開啟允許重複中獎。');
      return;
    }

    const currentRemaining = activePrize
      ? getPrizeRemainingCount(activePrize, winners)
      : 0;
    const chosenPrize =
      activePrize && currentRemaining > 0
        ? activePrize
        : availablePrizes[0] || null;

    if (!chosenPrize) {
      setStageNotice('所有獎項名額皆已抽畢，請於「獎項設定」新增獎項或調整數量。');
      return;
    }

    const quota = getPrizeRemainingCount(chosenPrize, winners);
    const picked = drawWinnersFromPool(
      eligibleParticipants,
      effectiveBatchCount,
      quota
    );

    if (picked.length === 0) {
      setStageNotice('候選名單不足或名額已滿，無法啟動雪球魔法陣。');
      return;
    }

    const records = createWinnerRecords(picked, chosenPrize, 'vortex');

    setActivePrizeId(chosenPrize.id);
    setPendingPrize(chosenPrize);
    setPendingParticipants(picked);
    setPendingWinners(records);
    setIsSpinning(true);
    setSpinTrigger((prev) => prev + 1);
    soundEngine.playStartWhoosh();
  }, [
    isSpinning,
    eligibleParticipants,
    winners,
    activePrize,
    availablePrizes,
    effectiveBatchCount,
  ]);

  const handleSpinComplete = useCallback(() => {
    setIsSpinning(false);
    setCelebrating(true);
    setFireworksBurstKey((prev) => prev + 1);
    soundEngine.playVictoryFanfare();

    setWinners((prev) => {
      const existingIds = new Set(prev.map((w) => w.id));
      const fresh = pendingWinners.filter((w) => !existingIds.has(w.id));
      return [...fresh, ...prev];
    });
  }, [pendingWinners]);

  /** Sends the winners' constellation back into the globe. */
  const handleDismissReveal = useCallback(() => {
    setCelebrating(false);
    setPendingParticipants([]);
    setAbsentPicks(new Set());
  }, []);

  const handleToggleAbsentPick = useCallback(
    (participantId: string) => {
      if (!celebrating || isSpinning) return;
      setAbsentPicks((prev) => {
        const next = new Set(prev);
        if (!next.delete(participantId)) next.add(participantId);
        return next;
      });
    },
    [celebrating, isSpinning],
  );

  /** Winners marked absent lose the prize and leave the pool; only their places are drawn again. */
  const handleRedrawAbsent = useCallback(() => {
    if (isSpinning || !pendingPrize || absentPicks.size === 0) return;
    const kept = pendingParticipants.filter((p) => !absentPicks.has(p.id));
    const vacated = pendingParticipants.length - kept.length;
    // Everyone just drawn sits this one out, with all of their tickets.
    const drawnTicketNos = new Set(pendingParticipants.map((p) => p.ticketNo));
    const absentTicketNos = new Set(
      pendingParticipants.filter((p) => absentPicks.has(p.id)).map((p) => p.ticketNo),
    );
    const pool = eligibleParticipants.filter((p) => !drawnTicketNos.has(p.ticketNo));
    const picked = drawWinnersFromPool(pool, vacated, vacated);
    const records = createWinnerRecords(picked, pendingPrize, 'vortex');
    const revoked = new Set(
      pendingWinners.filter((w) => absentPicks.has(w.participantId)).map((w) => w.id),
    );

    setParticipants((prev) =>
      prev.map((p) => (absentTicketNos.has(p.ticketNo) ? { ...p, absent: true } : p)),
    );
    setWinners((prev) => prev.filter((w) => !revoked.has(w.id)));
    // The next reveal is only the replacements; the winners who stayed are already recorded.
    setPendingWinners(records);
    setPendingParticipants(picked);
    setAbsentPicks(new Set());
    setCelebrating(false);

    if (picked.length === 0) {
      setStageNotice(`已移除 ${vacated} 位未到場得主並釋出名額，候選名單已無人可補抽。`);
      return;
    }
    setStageNotice('');
    setIsSpinning(true);
    setSpinTrigger((prev) => prev + 1);
    soundEngine.playStartWhoosh();
  }, [
    isSpinning,
    pendingPrize,
    absentPicks,
    pendingParticipants,
    pendingWinners,
    eligibleParticipants,
  ]);

  /** One presenter key: draw, then put the winners away, then draw again. */
  const handleAdvance = useCallback(() => {
    if (isSpinning) return;
    if (celebrating && absentPicks.size > 0) handleRedrawAbsent();
    else if (celebrating) handleDismissReveal();
    else handleStartDraw();
  }, [
    isSpinning,
    celebrating,
    absentPicks,
    handleRedrawAbsent,
    handleDismissReveal,
    handleStartDraw,
  ]);

  const handleForfeitRedraw = () => {
    const forfeitIds = new Set(pendingWinners.map((w) => w.id));
    setWinners((prev) => prev.filter((w) => !forfeitIds.has(w.id)));
    setCelebrating(false);
    setAbsentPicks(new Set());
    setStageNotice('已取消方才中獎紀錄並歸還獎項名額，請再次點擊啟動雪球魔法陣。');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTab !== 'stage') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleAdvance();
      } else if (e.key === 'Escape') {
        setImmersive(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, handleAdvance]);

  const handleAddPrize = (newPrizeData: Omit<Prize, 'id'>) => {
    const created: Prize = {
      ...newPrizeData,
      id: `prize-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setPrizes((prev) => [...prev, created]);
    setActivePrizeId(created.id);
  };

  const handleUpdatePrizeQuantity = (id: string, delta: number) => {
    setPrizes((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, quantity: Math.max(1, p.quantity + delta) } : p
      )
    );
  };

  const handleDeletePrize = (id: string) => {
    setPrizes((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((p) => p.id !== id);
      if (activePrizeId === id && next[0]) {
        setActivePrizeId(next[0].id);
      }
      return next;
    });
  };

  const handleAddParticipants = (items: Participant[]) => {
    setParticipants((prev) => [...items, ...prev]);
  };

  const handleDeleteParticipant = (id: string) => {
    setParticipants((prev) => prev.filter((p) => p.id !== id));
  };

  /** Empties the list and takes down any reveal still on stage; the winners' records stay. */
  const handleClearParticipants = () => {
    setParticipants([]);
    setPendingWinners([]);
    setPendingParticipants([]);
    setAbsentPicks(new Set());
    setCelebrating(false);
  };

  const handleResetWinners = () => {
    setWinners([]);
    setPendingWinners([]);
    setPendingParticipants([]);
    setCelebrating(false);
  };

  const totalRemainingPrizes = useMemo(
    () =>
      prizes.reduce(
        (sum, p) => sum + getPrizeRemainingCount(p, winners),
        0
      ),
    [prizes, winners]
  );

  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'stage', label: '雪球舞台' },
    { id: 'prizes', label: '獎項設定' },
    { id: 'participants', label: '名單管理' },
    { id: 'winners', label: '中獎名錄' },
  ];

  const onStage = activeTab === 'stage';
  const hudDocked = useSyncExternalStore(
    subscribeHudDocked,
    () => HUD_DOCKED.matches,
  );
  const displayPrize = pendingPrize && celebrating ? pendingPrize : activePrize;
  const displayEmblem =
    displayPrize ? EMBLEM_ASSETS[displayPrize.emblem] : EMBLEM_ASSETS.grand;

  return (
    <div
      ref={stageRef}
      className="relative min-h-screen bg-[#061A13] text-[#FFFDF7] flex flex-col"
    >
      {/* Off-stage tabs only: the stage tab is a full-page 3D scene.
          Bespoke Disney/Pixar Candy House, Stockings & Flying Santa Sleigh Backdrop */}
      {!onStage && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          >
            <img
              src={STAGE_BACKDROP_SRC}
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover opacity-58"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#061A13]/68 via-[#0A261B]/50 to-[#04120D]/88" />

            {/* Warm Emerald-Gold & Crimson Holiday Fairy-Light Glows */}
            <div className="stage-beam-left absolute -top-24 left-[14%] h-[78vh] w-80 bg-[radial-gradient(ellipse_at_top,rgba(255,224,125,0.28)_0%,rgba(220,38,38,0.1)_48%,transparent_76%)]" />
            <div className="stage-beam-right absolute -top-24 right-[14%] h-[78vh] w-80 bg-[radial-gradient(ellipse_at_top,rgba(52,211,153,0.24)_0%,rgba(255,224,125,0.08)_48%,transparent_76%)]" />
          </div>

          {/* Gentle Winter Snowfall */}
          <SnowfallOverlay />
        </>
      )}

      {/* Full-Screen Classic Christmas Red-Green-Gold Confetti & Fireworks Canvas */}
      <FireworksCanvas
        active={celebrating}
        burstKey={fireworksBurstKey}
      />

      {/* Strict 3-Zone Top Navigation Bar in Classic Christmas Pine Green & Gold */}
      <header
        className={`relative z-20 border-b border-[#FFE07D]/30 ${
          onStage ? 'bg-[#072117]/85' : 'bg-[#072117]/94'
        } ${onStage && immersive ? 'hidden' : ''}`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 sm:gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Title */}
          <a
            href="#stage"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('stage');
            }}
            className="font-display text-lg sm:text-xl font-black tracking-[0.08em] text-gold-metallic whitespace-nowrap shrink-0"
          >
            聖誕童話屋
          </a>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav
            aria-label="主導覽列"
            className="flex items-center gap-3 sm:gap-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative py-1 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[#FFF5CC]'
                      : 'text-[#C6E4D4] hover:text-[#FFFDF7]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[21px] h-[3px] rounded-full bg-gradient-to-r from-[#DC2626] via-[#FFE07D] to-[#22C55E]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={isFullscreen ? '離開全螢幕' : '全螢幕舞台'}
              className="inline-flex items-center gap-2 rounded-2xl border border-[#FFE07D]/45 bg-[#0F3A2A] px-2.5 sm:px-4 py-2 text-xs font-bold text-[#FFF3C4] transition-colors hover:border-[#FFE07D] hover:bg-[#15503A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">離開全螢幕</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">全螢幕舞台</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className={`relative z-10 flex-1 px-4 py-3.5 sm:px-6 lg:px-8 ${
          onStage ? 'pointer-events-none' : ''
        }`}
      >
        {onStage && (
          <>
            {/* The whole page is the 3D stage; everything below floats over it as HUD. */}
            <SnowglobeStage
              eligibleParticipants={eligiblePeople}
              targetWinners={pendingParticipants}
              isSpinning={isSpinning}
              spinTrigger={spinTrigger}
              celebrating={celebrating}
              immersive={immersive}
              insetRight={hudDocked && !immersive ? HUD_INSET_PX : 0}
              onGlobeSelect={() => setImmersive(true)}
              buttonLabel={
                !celebrating
                  ? '開始抽獎'
                  : absentPicks.size > 0
                    ? `補抽${absentPicks.size}位`
                    : '收回得主'
              }
              absentIds={absentPicks}
              onWinnerToggle={handleToggleAbsentPick}
              onAdvance={handleAdvance}
              onLeave={() => setImmersive(false)}
              onSpinComplete={handleSpinComplete}
            />

            {immersive && celebrating && (
              <p className="immersive-hint stage-caption fixed inset-x-0 bottom-10 text-center text-xs text-[#E3F5EB]">
                點擊名字可標記未到場 · 再按金牌移除並補抽
              </p>
            )}

            {immersive && (
              <p className="immersive-hint stage-caption fixed inset-x-0 bottom-5 text-center text-xs text-[#E3F5EB]">
                點擊底座金牌或按空白鍵抽獎 · 點水晶球以外或按 Esc 返回
              </p>
            )}

            {/* HUD, left zone: title and controls on top, the draw button at the bottom */}
            <div
              className={`min-h-[calc(100dvh-5.75rem)] flex-col lg:mr-[22rem] ${
                immersive ? 'hidden' : 'flex'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="stage-caption">
                  <p className="flex items-center gap-2 font-cinzel text-xs font-bold tracking-[0.26em] text-[#FFE07D]">
                    <Sparkles
                      className="h-4 w-4 text-[#F87171] shrink-0"
                      aria-hidden="true"
                    />
                    CHRISTMAS STARLIGHT SNOWGLOBE
                  </p>
                  <h1 className="mt-1 font-display text-2xl sm:text-3xl font-black tracking-wide text-gold-metallic text-balance">
                    聖誕星光水晶球 · 一次揭曉 {effectiveBatchCount} 位得主
                  </h1>
                </div>

                <div className="pointer-events-auto flex flex-wrap items-center gap-3">
                  {/* Fixed 20-at-once (Optional Custom Input + Quick Presets) */}
                  <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#FFE07D]/35 bg-[#0A2B1F]/94 px-2.5 py-1">
                    <label
                      htmlFor="batch-count-input"
                      className="text-xs font-bold text-[#FFE07D] whitespace-nowrap"
                    >
                      一次抽出
                    </label>
                    <input
                      id="batch-count-input"
                      data-testid="batch-count-input"
                      type="number"
                      min={1}
                      max={100}
                      disabled={isSpinning}
                      value={batchInputText}
                      onChange={(e) => setBatchInputText(e.target.value)}
                      placeholder="預設 20"
                      aria-label="一次抽獎人數（可選填，預設 20）"
                      className="font-mono-num w-16 rounded-lg border border-[#FFE07D]/40 bg-[#061A13] px-2 py-1 text-center text-xs font-bold text-[#FFFDF7] placeholder-[#82B59C] focus:border-[#FFE07D] focus:outline-none"
                    />
                    <span className="text-xs text-[#C6E4D4] whitespace-nowrap">
                      位（可選填）
                    </span>
                    <div className="ml-1 hidden sm:inline-flex items-center gap-1 border-l border-[#FFE07D]/20 pl-2">
                      {[1, 5, 10, 20].map((num) => (
                        <button
                          key={num}
                          type="button"
                          disabled={isSpinning}
                          onClick={() => handleSelectBatchPreset(num)}
                          className={`rounded-lg px-2 py-1 font-mono-num text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                            effectiveBatchCount === num
                              ? 'bg-gradient-to-b from-[#EF4444] to-[#B91C1C] text-[#FFFDF7] ring-1 ring-[#FFE07D]/70'
                              : 'text-[#C6E4D4] hover:bg-[#144734] hover:text-[#FFFDF7]'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="hidden xl:flex items-center gap-2 text-xs text-[#C6E4D4] font-mono-num">
                    <span>候選 {eligiblePeople.length} 位</span>
                    <span aria-hidden="true">·</span>
                    <span>剩餘 {totalRemainingPrizes} 份</span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        soundEnabled: !prev.soundEnabled,
                      }))
                    }
                    aria-label={
                      settings.soundEnabled ? '關閉慶祝音效' : '開啟慶祝音效'
                    }
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-[#FFE07D]/35 bg-[#0D3526]/94 px-3.5 py-2 text-xs font-bold text-[#FFF3C4] hover:border-[#FFE07D] hover:bg-[#144A36] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {settings.soundEnabled ? (
                      <>
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        聖誕鈴聲開啟
                      </>
                    ) : (
                      <>
                        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                        靜音模式
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1" />

              {/* Single Dominant Primary CTA */}
              <div className="flex flex-col items-center gap-1.5 pb-1">
                <button
                  type="button"
                  onClick={handleStartDraw}
                  disabled={isSpinning}
                  data-testid="start-draw-button"
                  className={`pointer-events-auto gold-shimmer-btn relative inline-flex items-center justify-center rounded-2xl border-2 border-[#FFF3C4]/90 bg-gradient-to-b from-[#EF4444] via-[#DC2626] to-[#991B1B] px-10 py-3.5 font-display text-lg font-black tracking-[0.1em] text-[#FFFDF7] shadow-[0_14px_38px_rgba(220,38,38,0.52)] transition-transform duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFF3C4] ${
                    isSpinning
                      ? 'cursor-not-allowed opacity-75 scale-[0.98]'
                      : 'cursor-pointer hover:scale-[1.03] active:scale-[0.98]'
                  }`}
                >
                  {isSpinning
                    ? '聖誕魔法陣旋轉開獎中…'
                    : `啟動雪球魔法陣 · 一次抽出 ${effectiveBatchCount} 位！`}
                </button>

                {celebrating && (
                  <div className="pointer-events-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDismissReveal}
                      data-testid="dismiss-reveal-button"
                      className="rounded-xl border border-[#FFE07D]/45 bg-[#0D3526]/94 px-3.5 py-1.5 text-xs font-bold text-[#FFF3C4] hover:border-[#FFE07D] hover:bg-[#144A36] whitespace-nowrap cursor-pointer"
                    >
                      收回得主星座
                    </button>
                    <button
                      type="button"
                      onClick={handleForfeitRedraw}
                      data-testid="forfeit-redraw-button"
                      className="rounded-xl border border-[#FDA4AF]/45 bg-[#3B1016]/94 px-3.5 py-1.5 text-xs font-bold text-[#FECDD3] hover:border-[#FDA4AF] hover:bg-[#52151E] whitespace-nowrap cursor-pointer"
                    >
                      本輪棄權重抽
                    </button>
                    {absentPicks.size > 0 && (
                      <button
                        type="button"
                        onClick={handleRedrawAbsent}
                        data-testid="redraw-absent-button"
                        className="rounded-xl border border-[#FDA4AF] bg-[#7A1524]/94 px-3.5 py-1.5 text-xs font-bold text-[#FFF1F2] hover:bg-[#96192C] whitespace-nowrap cursor-pointer"
                      >
                        移除未到場 {absentPicks.size} 位並補抽
                      </button>
                    )}
                  </div>
                )}

                {stageNotice ? (
                  <p
                    role="alert"
                    className="stage-caption text-center text-xs font-bold text-[#FDA4AF]"
                  >
                    {stageNotice}
                  </p>
                ) : (
                  <p className="stage-caption text-xs text-[#E3F5EB]">
                    點擊按鈕或按空白鍵抽出 {effectiveBatchCount}{' '}
                    位得主；點擊水晶球可放大並隱藏所有介面
                  </p>
                )}
              </div>
            </div>

            {/* HUD, right dock (below the stage on narrow screens): prize and winners.
                Its width plus margins is HUD_INSET_PX. */}
            <aside
              hidden={immersive}
              className="pointer-events-auto mt-4 space-y-4 lg:fixed lg:bottom-4 lg:right-6 lg:top-20 lg:mt-0 lg:w-80 lg:overflow-y-auto">
              {/* Featured Prize Card with Cute 3D Pixar Candy House / Sleigh / Stocking Art */}
              {displayPrize && (
                <div className="hud-surface overflow-hidden rounded-3xl p-5">
                  <div className="flex items-center gap-4">
                    <img
                      src={displayEmblem.src}
                      alt={displayEmblem.alt}
                      referrerPolicy="no-referrer"
                      className="h-22 w-22 shrink-0 rounded-2xl border-2 border-[#FFE07D]/65 object-cover shadow-[0_8px_24px_rgba(3,14,10,0.55)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#FFE07D]">
                        目前雪球開獎目標
                      </p>
                      <h2 className="mt-1 truncate font-display text-lg font-black text-[#FFFDF7]">
                        {displayPrize.name}
                      </h2>
                      <div className="mt-1 flex items-center gap-2 text-xs text-[#C6E4D4]">
                        <span>{displayPrize.tier}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">
                          剩餘 {remainingMap[displayPrize.id] ?? 0} /{' '}
                          {displayPrize.quantity}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Prize Roster Selector */}
              <div className="hud-surface rounded-3xl p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-base font-black text-[#FFE699]">
                    聖誕禮物清單
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('prizes')}
                    className="text-xs font-bold text-[#C6E4D4] underline-offset-4 hover:text-[#FFFDF7] hover:underline cursor-pointer"
                  >
                    管理獎項
                  </button>
                </div>

                <div className="relative">
                  <ul className="max-h-[268px] space-y-1.5 overflow-y-auto pr-1 pb-4">
                    {prizes.map((prize) => {
                      const remaining = remainingMap[prize.id] ?? 0;
                      const isSelected = prize.id === activePrizeId;
                      return (
                        <li key={prize.id}>
                          <button
                            type="button"
                            disabled={isSpinning}
                            onClick={() => setActivePrizeId(prize.id)}
                            className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#C81E32]/90 text-[#FFFDF7] ring-1 ring-[#FFE07D]/75'
                                : 'text-[#E3F5EB] hover:bg-[#124532]'
                            } ${remaining <= 0 ? 'opacity-45' : ''}`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold">
                                {prize.name}
                              </p>
                              <p className="truncate text-[11px] text-[#C6E4D4]">
                                {prize.tier}
                              </p>
                            </div>
                            <span className="font-mono-num text-xs font-bold text-[#FFE07D] shrink-0">
                              {remaining}/{prize.quantity}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              {/* Recent Winners Mini Feed */}
              <div className="hud-surface rounded-3xl p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-base font-black text-[#FFE699]">
                    最新得獎快訊
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('winners')}
                    className="text-xs font-bold text-[#C6E4D4] underline-offset-4 hover:text-[#FFFDF7] hover:underline cursor-pointer"
                  >
                    全部名錄（{winners.length}）
                  </button>
                </div>

                {winners.length === 0 ? (
                  <p className="py-3 text-xs text-[#B3D8C5]">
                    還沒開出獎項，快啟動雪球魔法陣一次抽出 {effectiveBatchCount}{' '}
                    位聖誕幸運兒！
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {winners.slice(0, 4).map((w) => (
                      <li
                        key={w.id}
                        className="flex items-center justify-between gap-2 border-b border-[#FFE07D]/15 pb-2 last:border-b-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#FFFDF7]">
                            {w.participantName}
                          </p>
                          <p className="truncate text-[11px] text-[#C6E4D4]">
                            {w.prizeTier} · {w.prizeName}
                          </p>
                        </div>
                        <span className="font-mono-num text-[11px] font-bold text-[#FFE07D] shrink-0">
                          {w.ticketNo}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </aside>
          </>
        )}

        {activeTab === 'prizes' && (
          <PrizeManager
            prizes={prizes}
            winners={winners}
            activePrizeId={activePrizeId}
            onSelectActivePrize={(id) => {
              setActivePrizeId(id);
              setActiveTab('stage');
            }}
            onAddPrize={handleAddPrize}
            onUpdateQuantity={handleUpdatePrizeQuantity}
            onDeletePrize={handleDeletePrize}
          />
        )}

        {activeTab === 'participants' && (
          <ParticipantManager
            participants={participants}
            winners={winners}
            allowRepeatWinners={settings.allowRepeatWinners}
            onToggleRepeatWinners={(allow) =>
              setSettings((prev) => ({ ...prev, allowRepeatWinners: allow }))
            }
            onAddParticipants={handleAddParticipants}
            onDeleteParticipant={handleDeleteParticipant}
            onClearParticipants={handleClearParticipants}
            onToggleAbsent={(id) =>
              setParticipants((prev) => {
                // Being absent is about the person, so all of their tickets follow.
                const target = prev.find((p) => p.id === id);
                if (!target) return prev;
                return prev.map((p) =>
                  p.ticketNo === target.ticketNo ? { ...p, absent: !target.absent } : p,
                );
              })
            }
          />
        )}

        {activeTab === 'winners' && (
          <WinnersHall
            winners={winners}
            prizes={prizes}
            onResetWinners={handleResetWinners}
            onToggleClaimed={(id) =>
              setWinners((prev) =>
                prev.map((w) =>
                  w.id === id
                    ? { ...w, claimedAt: w.claimedAt ? undefined : new Date().toISOString() }
                    : w,
                ),
              )
            }
          />
        )}
      </main>
    </div>
  );
}
