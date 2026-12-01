import { useMemo, useState } from 'react';
import { Download, Gift, RotateCcw } from 'lucide-react';
import { GingerbreadAvatar } from './GingerbreadAvatar';
import { Prize, WinnerRecord } from '../types/lottery';
import {
  exportWinnersToCsv,
  formatDrawTimestamp,
} from '../utils/lotteryEngine';

interface WinnersHallProps {
  winners: WinnerRecord[];
  prizes: Prize[];
  onResetWinners: () => void;
  /** Marks a prize as handed over, or takes the mark back. */
  onToggleClaimed: (winnerId: string) => void;
}

export function WinnersHall({
  winners,
  prizes,
  onResetWinners,
  onToggleClaimed,
}: WinnersHallProps) {
  const [prizeFilter, setPrizeFilter] = useState<string>('all');
  const [confirmingReset, setConfirmingReset] = useState(false);

  const filteredWinners = useMemo(() => {
    if (prizeFilter === 'all') return winners;
    return winners.filter((w) => w.prizeId === prizeFilter);
  }, [winners, prizeFilter]);

  const handleDownloadCsv = () => {
    if (winners.length === 0) return;
    const csv = exportWinnersToCsv(winners);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `聖誕童話屋_中獎名錄_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mx-auto w-full max-w-6xl space-y-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#FFE07D]/25 pb-5">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-black text-[#FFFDF7]">
            聖誕榮耀中獎名錄
          </h2>
          <p className="mt-1 text-sm text-[#C6E4D4]">
            即時典藏每位得獎夥伴的聖誕雪球奇蹟時刻，支援一鍵匯出 Excel CSV 名冊。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={winners.length === 0}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-[#FFE27D] to-[#F59E0B] px-4 py-2 text-sm font-black text-[#2B1503] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            匯出 CSV 名冊
          </button>

          {!confirmingReset ? (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              disabled={winners.length === 0}
              className="inline-flex items-center gap-2 rounded-lg border border-[#B91C2E]/45 bg-[#241017] px-4 py-2 text-sm font-medium text-[#F5B8C0] hover:bg-[#361420] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              重置抽獎紀錄
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#E11D48]/60 bg-[#2E1019] px-3 py-1.5 text-xs">
              <span className="text-[#FFD4DC]">確認清空全部紀錄？</span>
              <button
                type="button"
                onClick={() => {
                  onResetWinners();
                  setConfirmingReset(false);
                }}
                className="rounded bg-[#B91C2E] px-2.5 py-1 font-semibold text-white hover:bg-[#DC2626] whitespace-nowrap cursor-pointer"
              >
                確認重置
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="rounded px-2 py-1 text-[#D4C3A3] hover:text-white whitespace-nowrap cursor-pointer"
              >
                取消
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Prize Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPrizeFilter('all')}
          className={`rounded-2xl px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            prizeFilter === 'all'
              ? 'bg-[#DC2626] text-[#FFFDF7] ring-1 ring-[#FFE07D]/70'
              : 'border border-[#FFE07D]/25 bg-[#0A2A1E] text-[#C6E4D4] hover:border-[#FFE07D]/60'
          }`}
        >
          全部獎項（{winners.length}）
        </button>
        {prizes.map((p) => {
          const count = winners.filter((w) => w.prizeId === p.id).length;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPrizeFilter(p.id)}
              className={`rounded-2xl px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                prizeFilter === p.id
                  ? 'bg-[#DC2626] text-[#FFFDF7] ring-1 ring-[#FFE07D]/70'
                  : 'border border-[#FFE07D]/25 bg-[#0A2A1E] text-[#C6E4D4] hover:border-[#FFE07D]/60'
              }`}
            >
              {p.tier}（{count}）
            </button>
          );
        })}
      </div>

      {/* Winners Honor Roll */}
      {filteredWinners.length === 0 ? (
        <div className="gala-surface rounded-3xl py-16 text-center">
          <p className="font-display text-xl font-black text-[#FFE699]">
            尚無開獎紀錄
          </p>
          <p className="mt-2 text-sm text-[#C6E4D4]">
            前往「雪球舞台」啟動聖誕水晶雪球魔法陣，一次抽出今晚 20 位幸運得主！
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredWinners.map((record) => {
            return (
              <article
                key={record.id}
                data-testid="winner-history-card"
                className="gala-surface relative flex items-start gap-4 rounded-3xl p-5"
              >
                <GingerbreadAvatar className="h-14 w-14 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#FFE07D]">
                    <span>{record.prizeTier}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{record.prizeName}</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-xl font-black text-[#FFFDF7]">
                    {record.participantName}
                  </h3>
                  <div className="mt-1 flex items-center gap-2 text-xs text-[#C6E4D4]">
                    <span className="font-mono-num">{record.ticketNo}</span>
                    <span aria-hidden="true">·</span>
                    <span>{record.department}</span>
                  </div>
                  <p className="mt-2 font-mono-num text-[11px] text-[#9ECBB4]">
                    {formatDrawTimestamp(record.drawnAt)}
                  </p>
                </div>
                {record.claimedAt ? (
                  <button
                    type="button"
                    onClick={() => onToggleClaimed(record.id)}
                    data-testid="claimed-stamp"
                    title={`${formatDrawTimestamp(record.claimedAt)} 領獎 · 點擊可取消`}
                    className="claimed-stamp absolute bottom-4 right-4 cursor-pointer"
                  >
                    已領獎
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleClaimed(record.id)}
                    data-testid="claim-button"
                    className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#FFE27D] to-[#F59E0B] px-3 py-1.5 text-xs font-black text-[#2B1503] hover:brightness-110 whitespace-nowrap cursor-pointer"
                  >
                    <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                    領獎
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
