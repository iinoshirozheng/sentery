import { RotateCcw, Check, Volume2 } from 'lucide-react';
import { EMBLEM_ASSETS } from '../data/seedData';
import { Prize, WinnerRecord } from '../types/lottery';
import { soundEngine } from '../utils/soundEngine';

interface WinnerRevealModalProps {
  open: boolean;
  prize: Prize | null;
  winners: WinnerRecord[];
  onConfirm: () => void;
  onForfeitRedraw: () => void;
  onReplayCelebration: () => void;
}

export function WinnerRevealModal({
  open,
  prize,
  winners,
  onConfirm,
  onForfeitRedraw,
  onReplayCelebration,
}: WinnerRevealModalProps) {
  if (!open || !prize || winners.length === 0) return null;

  const emblem = EMBLEM_ASSETS[prize.emblem] || EMBLEM_ASSETS.grand;
  const isBatchBoard = winners.length > 6;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="winner-modal-title"
      data-testid="winner-reveal-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#04120D]/88 p-4"
    >
      {/* Warm Christmas Emerald-Red-Gold Starlight Halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[580px] w-[580px] rounded-full bg-[radial-gradient(circle,rgba(255,224,125,0.3)_0%,rgba(220,38,38,0.18)_46%,transparent_72%)]"
      />

      <div
        className={`relative flex w-full flex-col overflow-hidden rounded-3xl border-2 border-[#FFE07D]/75 bg-gradient-to-b from-[#0F3C2B] via-[#09271C] to-[#061A13] shadow-2xl ${
          isBatchBoard
            ? 'max-w-5xl max-h-[90vh] p-5 sm:p-7'
            : 'max-w-2xl max-h-[90vh] p-6 sm:p-9'
        }`}
      >
        {/* Top Festive Red-White-Green Candy Trim Bar */}
        <div
          aria-hidden="true"
          className="candy-ribbon-bar pointer-events-none absolute inset-x-0 top-0 h-2.5"
        />

        {/* Header with Adorable Pixar Character / Candy House / Sleigh / Stocking Portrait */}
        <div
          className={
            isBatchBoard
              ? 'flex flex-col sm:flex-row items-center justify-center gap-4 pt-1 text-center sm:text-left'
              : 'flex flex-col items-center pt-1 text-center'
          }
        >
          <div
            className={`relative shrink-0 overflow-hidden rounded-full border-[3px] border-[#FFF3C4] bg-[#0B2E21] shadow-[0_0_28px_rgba(255,224,125,0.45)] ${
              isBatchBoard
                ? 'h-20 w-20 sm:h-22 sm:w-22'
                : 'h-28 w-28 sm:h-32 sm:w-32'
            }`}
          >
            <img
              src={emblem.src}
              alt={emblem.alt}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>

          <div className="min-w-0">
            <p className="font-cinzel text-xs font-bold tracking-[0.22em] text-[#FFE07D]">
              MERRY CHRISTMAS · 雪球魔法陣幸運揭曉（共 {winners.length} 位）
            </p>

            <h2
              id="winner-modal-title"
              className={`mt-1 font-display font-black tracking-wide text-gold-metallic ${
                isBatchBoard ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
              }`}
            >
              {prize.tier} · {prize.name}
            </h2>

            {prize.subtitle && (
              <p className="mt-1 text-xs sm:text-sm text-[#D6EFE1]">
                {prize.subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="gala-divider my-4 sm:my-5 shrink-0" />

        {/* Winner Plaques: All 20 displayed at once in a crisp 5x4 grid! */}
        <div
          className={`grid overflow-y-auto pr-1 ${
            winners.length === 1
              ? 'grid-cols-1 max-w-md mx-auto gap-3 w-full'
              : winners.length <= 2
                ? 'grid-cols-1 sm:grid-cols-2 gap-3'
                : winners.length <= 6
                  ? 'grid-cols-2 sm:grid-cols-3 gap-3'
                  : 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5'
          }`}
        >
          {winners.map((winner, index) => (
            <div
              key={winner.id}
              data-testid="winner-plaque"
              className={`rounded-2xl border border-[#FFE07D]/65 bg-gradient-to-b from-[#C81E32]/94 via-[#981527]/96 to-[#640D1A]/98 text-center ${
                isBatchBoard ? 'px-3 py-3' : 'px-5 py-5'
              }`}
            >
              <div className="flex items-center justify-between gap-1 font-mono-num text-[10px] text-[#FFE899]">
                <span>#{String(index + 1).padStart(2, '0')}</span>
                <span className="truncate">{winner.ticketNo}</span>
              </div>
              <p
                className={`mt-1 font-display font-black tracking-wider text-[#FFFDF7] truncate ${
                  isBatchBoard
                    ? 'text-lg sm:text-xl'
                    : 'text-2xl sm:text-3xl'
                }`}
              >
                {winner.participantName}
              </p>
              <p className="mt-0.5 text-[11px] text-[#FFE2E5] truncate">
                {winner.department}
              </p>
            </div>
          ))}
        </div>

        {/* Action Buttons */}
        <div className="mt-5 sm:mt-6 flex flex-wrap items-center justify-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onConfirm}
            className="gold-shimmer-btn relative inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#FFE27D] to-[#F59E0B] px-6 py-3 text-sm font-black text-[#2B1503] shadow-[0_8px_24px_rgba(245,158,11,0.38)] transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFF3C4]"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            確認並繼續抽獎
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playVictoryFanfare();
              onReplayCelebration();
            }}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[#FFE07D]/45 bg-[#124532] px-4 py-3 text-sm font-bold text-[#FFF3C4] transition-colors hover:border-[#FFE07D] hover:bg-[#195D44] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            再次噴發彩帶
          </button>

          <button
            type="button"
            onClick={onForfeitRedraw}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[#F43F5E]/45 bg-[#3A1420] px-4 py-3 text-sm font-bold text-[#FFD2DA] transition-colors hover:border-[#FB7185] hover:bg-[#521A2B] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            棄權重抽
          </button>
        </div>
      </div>
    </div>
  );
}
