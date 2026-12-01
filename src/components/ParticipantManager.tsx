import { FormEvent, useMemo, useState } from 'react';
import { Search, Trash2, Upload, UserPlus, UserX } from 'lucide-react';
import { Participant, WinnerRecord } from '../types/lottery';
import { parseBatchParticipants, uniqueByTicketNo } from '../utils/lotteryEngine';

interface ParticipantManagerProps {
  participants: Participant[];
  winners: WinnerRecord[];
  allowRepeatWinners: boolean;
  onToggleRepeatWinners: (allow: boolean) => void;
  onAddParticipants: (items: Participant[]) => void;
  onDeleteParticipant: (id: string) => void;
  /** Empties the whole list, ready for a fresh import. */
  onClearParticipants: () => void;
  /** Marks a guest as not present (left out of every draw), or back again. */
  onToggleAbsent: (id: string) => void;
}

export function ParticipantManager({
  participants,
  winners,
  allowRepeatWinners,
  onToggleRepeatWinners,
  onAddParticipants,
  onDeleteParticipant,
  onClearParticipants,
  onToggleAbsent,
}: ParticipantManagerProps) {
  const [singleTicketNo, setSingleTicketNo] = useState('');
  const [singleName, setSingleName] = useState('');
  const [singleDept, setSingleDept] = useState('');
  const [singleError, setSingleError] = useState('');

  const [batchText, setBatchText] = useState('');
  const [batchFeedback, setBatchFeedback] = useState('');
  const [confirmingClear, setConfirmingClear] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');

  // Each row is one ticket; rows sharing a ticket number are the same person.
  const people = useMemo(() => uniqueByTicketNo(participants), [participants]);
  const wonSet = useMemo(
    () => new Set(winners.map((w) => w.ticketNo)),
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
    const ticketNo = singleTicketNo.trim();
    const trimmed = singleName.trim();
    if (!ticketNo || !trimmed) {
      setSingleError('請輸入員工編號與姓名。');
      return;
    }
    const newPerson: Participant = {
      id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ticketNo,
      name: trimmed,
      department: singleDept.trim() || '聖誕盛典貴賓',
    };
    onAddParticipants([newPerson]);
    setSingleTicketNo('');
    setSingleName('');
    setSingleDept('');
    setSingleError('');
  };

  const handleBatchImport = (e: FormEvent) => {
    e.preventDefault();
    const { participants: parsed, skipped } = parseBatchParticipants(batchText);
    if (parsed.length === 0) {
      setBatchFeedback('沒有可匯入的資料：每行都要有員工編號與姓名。');
      return;
    }
    onAddParticipants(parsed);
    // Lines that could not be used stay in the box, ready to be fixed and imported again.
    setBatchText(skipped.join('\n'));
    setBatchFeedback(
      skipped.length === 0
        ? `已成功匯入 ${parsed.length} 張抽獎券。`
        : `已匯入 ${parsed.length} 張抽獎券；${skipped.length} 行缺少員工編號或姓名，已留在上方待修正。`,
    );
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
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="guest-ticket-no" className="block text-xs font-bold text-[#C6E4D4]">
                  員工編號
                </label>
                <input
                  id="guest-ticket-no"
                  type="text"
                  value={singleTicketNo}
                  onChange={(e) => setSingleTicketNo(e.target.value)}
                  placeholder="例如：XMAS-108"
                  className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] px-3.5 py-2.5 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
                />
              </div>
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
              每行一張抽獎券，須以員工編號開頭：「員工編號, 姓名」或「員工編號, 姓名, 部門」；同一編號貼幾行就是幾張
            </label>
            <textarea
              id="batch-input"
              rows={3}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={'XMAS-107, 王曉明, 星光研發部\nXMAS-108, 李雅婷, 聖誕村辦公室'}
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
            <span>
              {people.length} 人 · {participants.length} 張券
            </span>
            <span aria-hidden="true">·</span>
            <span>
              待抽{' '}
              {allowRepeatWinners
                ? people.length
                : people.filter((p) => !wonSet.has(p.ticketNo)).length}{' '}
              人
            </span>
          </div>

          {!confirmingClear ? (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              disabled={participants.length === 0}
              data-testid="clear-participants-button"
              className="ml-auto inline-flex items-center gap-2 rounded-lg border border-[#B91C2E]/45 bg-[#241017] px-4 py-2 text-sm font-medium text-[#F5B8C0] hover:bg-[#361420] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserX className="h-4 w-4" aria-hidden="true" />
              移除所有人
            </button>
          ) : (
            <div className="ml-auto inline-flex items-center gap-2 rounded-lg border border-[#E11D48]/60 bg-[#2E1019] px-3 py-1.5 text-xs">
              <span className="text-[#FFD4DC]">
                確認移除全部 {people.length} 人（{participants.length} 張券）？
              </span>
              <button
                type="button"
                onClick={() => {
                  onClearParticipants();
                  setConfirmingClear(false);
                }}
                data-testid="confirm-clear-participants"
                className="rounded bg-[#B91C2E] px-2.5 py-1 font-semibold text-white hover:bg-[#DC2626] whitespace-nowrap cursor-pointer"
              >
                確認移除
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="rounded px-2 py-1 text-[#D4C3A3] hover:text-white whitespace-nowrap cursor-pointer"
              >
                取消
              </button>
            </div>
          )}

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
              placeholder="搜尋員工編號、姓名或部門"
              className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] py-2 pl-9 pr-3 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#FFE07D]/20 text-xs font-bold text-[#C6E4D4]">
                <th className="py-3 pr-4 font-bold">員工編號</th>
                <th className="py-3 pr-4 font-bold">姓名</th>
                <th className="py-3 pr-4 font-bold">所屬部門</th>
                <th className="py-3 pr-4 font-bold">抽獎狀態</th>
                <th className="py-3 text-right font-bold">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FFE07D]/12">
              {filtered.map((p) => {
                const hasWon = wonSet.has(p.ticketNo);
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
                          p.absent
                            ? 'text-[#FDA4AF] font-bold'
                            : hasWon
                              ? 'text-[#FFE07D] font-bold'
                              : 'text-[#9ECBB4]'
                        }
                      >
                        {p.absent ? '未到場' : hasWon ? '已中獎' : '候選中'}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onToggleAbsent(p.id)}
                        className="mr-1 inline-flex items-center rounded px-2 py-1 text-xs text-[#C6E4D4] hover:bg-[#124532] hover:text-[#FFFDF7] cursor-pointer"
                      >
                        {p.absent ? '恢復到場' : '標記未到場'}
                      </button>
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
