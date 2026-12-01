import { FormEvent, useMemo, useState } from 'react';
import { Search, Trash2, Upload, UserPlus } from 'lucide-react';
import { Participant, WinnerRecord } from '../types/lottery';
import { parseBatchParticipants } from '../utils/lotteryEngine';

interface ParticipantManagerProps {
  participants: Participant[];
  winners: WinnerRecord[];
  allowRepeatWinners: boolean;
  onToggleRepeatWinners: (allow: boolean) => void;
  onAddParticipants: (items: Participant[]) => void;
  onDeleteParticipant: (id: string) => void;
}

export function ParticipantManager({
  participants,
  winners,
  allowRepeatWinners,
  onToggleRepeatWinners,
  onAddParticipants,
  onDeleteParticipant,
}: ParticipantManagerProps) {
  const [singleName, setSingleName] = useState('');
  const [singleDept, setSingleDept] = useState('');
  const [singleError, setSingleError] = useState('');

  const [batchText, setBatchText] = useState('');
  const [batchFeedback, setBatchFeedback] = useState('');

  const [searchQuery, setSearchQuery] = useState('');

  const wonSet = useMemo(
    () => new Set(winners.map((w) => w.participantId)),
    [winners]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q) ||
        p.ticketNo.toLowerCase().includes(q)
    );
  }, [participants, searchQuery]);

  const handleAddSingle = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = singleName.trim();
    if (!trimmed) {
      setSingleError('請輸入貴賓姓名。');
      return;
    }
    const nextNum = participants.length + 1;
    const newPerson: Participant = {
      id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ticketNo: `XMAS-${String(nextNum).padStart(3, '0')}`,
      name: trimmed,
      department: singleDept.trim() || '聖誕盛典貴賓',
    };
    onAddParticipants([newPerson]);
    setSingleName('');
    setSingleDept('');
    setSingleError('');
  };

  const handleBatchImport = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseBatchParticipants(batchText, participants.length);
    if (parsed.length === 0) {
      setBatchFeedback('請輸入至少一筆有效的名單資料。');
      return;
    }
    onAddParticipants(parsed);
    setBatchText('');
    setBatchFeedback(`已成功匯入 ${parsed.length} 位盛典貴賓。`);
  };

  return (
    <section className="mx-auto w-full max-w-6xl space-y-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#FFE07D]/25 pb-5">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-black text-[#FFFDF7]">
            派對名單管理
          </h2>
          <p className="mt-1 text-sm text-[#C6E4D4]">
            管理參加聖誕童話派對的抽獎名冊，支援單筆新增與多行批次貼上匯入。
          </p>
        </div>

        <label className="inline-flex items-center gap-3 text-sm font-bold text-[#D6EFE1] cursor-pointer">
          <input
            type="checkbox"
            checked={allowRepeatWinners}
            onChange={(e) => onToggleRepeatWinners(e.target.checked)}
            className="h-4 w-4 rounded border-[#FFE07D]/45 bg-[#061A13] accent-[#DC2626]"
          />
          <span>允許重複中獎</span>
        </label>
      </div>

      {/* Add & Batch Import Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleAddSingle}
          className="gala-surface flex flex-col justify-between rounded-3xl p-6 space-y-4"
          noValidate
        >
          <div className="space-y-4">
            <h3 className="font-display text-lg font-black text-[#FFE699]">
              新增單筆貴賓
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="guest-name" className="block text-xs font-bold text-[#C6E4D4]">
                  貴賓姓名
                </label>
                <input
                  id="guest-name"
                  type="text"
                  value={singleName}
                  onChange={(e) => setSingleName(e.target.value)}
                  placeholder="例如：王曉明"
                  className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] px-3.5 py-2.5 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="guest-dept" className="block text-xs font-bold text-[#C6E4D4]">
                  所屬部門（選填）
                </label>
                <input
                  id="guest-dept"
                  type="text"
                  value={singleDept}
                  onChange={(e) => setSingleDept(e.target.value)}
                  placeholder="例如：玩具設計組"
                  className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] px-3.5 py-2.5 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
                />
              </div>
            </div>
            {singleError && (
              <p role="alert" className="text-sm text-[#FDA4AF]">
                {singleError}
              </p>
            )}
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-[#FFE27D] to-[#F59E0B] px-5 py-2.5 text-sm font-black text-[#2B1503] transition-transform hover:scale-[1.02] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              加入名冊
            </button>
          </div>
        </form>

        <form
          onSubmit={handleBatchImport}
          className="gala-surface rounded-3xl p-6 space-y-4"
          noValidate
        >
          <h3 className="font-display text-lg font-black text-[#FFE699]">
            批次貼上匯入
          </h3>
          <div className="space-y-1.5">
            <label htmlFor="batch-input" className="block text-xs font-bold text-[#C6E4D4]">
              每行一位，格式支援「姓名」或「姓名, 部門」或「編號, 姓名, 部門」
            </label>
            <textarea
              id="batch-input"
              rows={3}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={'王曉明, 星光研發部\nXMAS-108, 李雅婷, 聖誕村辦公室'}
              className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] px-3.5 py-2.5 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-2xl border border-[#FFE07D]/45 bg-[#124532] px-4 py-2 text-sm font-bold text-[#FFF3C4] hover:bg-[#195D44] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              匯入名單
            </button>
            {batchFeedback && (
              <span className="text-xs font-bold text-[#FFE07D]">{batchFeedback}</span>
            )}
          </div>
        </form>
      </div>

      {/* Search & Participant Table */}
      <div className="gala-surface rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-[#D6EFE1] font-mono-num">
            <span>總人數 {participants.length}</span>
            <span aria-hidden="true">·</span>
            <span>
              待抽{' '}
              {allowRepeatWinners
                ? participants.length
                : participants.filter((p) => !wonSet.has(p.id)).length}
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86BFA3]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="搜尋貴賓名單"
              placeholder="搜尋編號、姓名或部門"
              className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] py-2 pl-9 pr-3 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#FFE07D]/20 text-xs font-bold text-[#C6E4D4]">
                <th className="py-3 pr-4 font-bold">貴賓編號</th>
                <th className="py-3 pr-4 font-bold">姓名</th>
                <th className="py-3 pr-4 font-bold">所屬部門</th>
                <th className="py-3 pr-4 font-bold">抽獎狀態</th>
                <th className="py-3 text-right font-bold">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FFE07D]/12">
              {filtered.map((p) => {
                const hasWon = wonSet.has(p.id);
                return (
                  <tr key={p.id} className="hover:bg-[#124532]/65">
                    <td className="py-3 pr-4 font-mono-num text-xs font-bold text-[#FFE07D]">
                      {p.ticketNo}
                    </td>
                    <td className="py-3 pr-4 font-bold text-[#FFFDF7]">
                      {p.name}
                    </td>
                    <td className="py-3 pr-4 text-[#C6E4D4]">{p.department}</td>
                    <td className="py-3 pr-4 text-xs">
                      <span
                        className={
                          hasWon ? 'text-[#FFE07D] font-bold' : 'text-[#9ECBB4]'
                        }
                      >
                        {hasWon ? '已中獎' : '候選中'}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteParticipant(p.id)}
                        aria-label={`移除貴賓 ${p.name}`}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[#E5A3AC] hover:bg-[#31121D] hover:text-[#FDA4AF] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        移除
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-sm text-[#9ECBB4]"
                  >
                    找不到符合條件的貴賓資料。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
