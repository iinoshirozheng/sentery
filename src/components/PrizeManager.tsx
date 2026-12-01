import { FormEvent, useState } from 'react';
import { Plus, Trash2, Minus } from 'lucide-react';
import { EMBLEM_ASSETS } from '../data/seedData';
import { EmblemKey, Prize, WinnerRecord } from '../types/lottery';
import { getPrizeRemainingCount } from '../utils/lotteryEngine';

interface PrizeManagerProps {
  prizes: Prize[];
  winners: WinnerRecord[];
  activePrizeId: string;
  onSelectActivePrize: (id: string) => void;
  onAddPrize: (prize: Omit<Prize, 'id'>) => void;
  onUpdateQuantity: (id: string, delta: number) => void;
  onDeletePrize: (id: string) => void;
}

export function PrizeManager({
  prizes,
  winners,
  activePrizeId,
  onSelectActivePrize,
  onAddPrize,
  onUpdateQuantity,
  onDeletePrize,
}: PrizeManagerProps) {
  const [tier, setTier] = useState('');
  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [quantity, setQuantity] = useState('20');
  const [emblem, setEmblem] = useState<EmblemKey>('grand');
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedTier = tier.trim();
    const trimmedName = name.trim();
    const parsedQty = Number.parseInt(quantity, 10);

    if (!trimmedTier || !trimmedName) {
      setError('請完整填寫獎項等級與獎品名稱。');
      return;
    }
    if (Number.isNaN(parsedQty) || parsedQty < 1 || parsedQty > 999) {
      setError('名額數量必須介於 1 至 999 之間。');
      return;
    }

    onAddPrize({
      tier: trimmedTier,
      name: trimmedName,
      subtitle: subtitle.trim() || '聖誕盛典尊榮限定好禮',
      quantity: parsedQty,
      emblem,
      accent: emblem === 'first' ? 'crimson' : emblem === 'special' ? 'amber' : 'gold',
    });

    setTier('');
    setName('');
    setSubtitle('');
    setQuantity('20');
    setError('');
  };

  const totalQuota = prizes.reduce((sum, p) => sum + p.quantity, 0);
  const totalRemaining = prizes.reduce(
    (sum, p) => sum + getPrizeRemainingCount(p, winners),
    0
  );

  return (
    <section className="mx-auto w-full max-w-6xl space-y-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#FFE07D]/25 pb-5">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-black text-[#FFFDF7]">
            聖誕禮物設定
          </h2>
          <p className="mt-1 text-sm text-[#C6E4D4]">
            所有可愛聖誕禮物將自動同步至雪球魔法陣開獎舞台，並即時追蹤剩餘名額。
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm text-[#D6EFE1] font-mono-num">
          <span>共 {prizes.length} 個獎項</span>
          <span aria-hidden="true">·</span>
          <span>剩餘 {totalRemaining} / {totalQuota} 名額</span>
        </div>
      </div>

      {/* Add Prize Form */}
      <form
        onSubmit={handleSubmit}
        className="gala-surface rounded-3xl p-6 space-y-5"
        noValidate
      >
        <h3 className="font-display text-lg font-black text-[#FFE699]">
          新增聖誕禮物
        </h3>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label htmlFor="prize-tier" className="block text-xs font-bold text-[#C6E4D4]">
              獎項等級
            </label>
            <input
              id="prize-tier"
              type="text"
              value={tier}
              onChange={(e) => setTier(e.target.value)}
              placeholder="例如：聖誕驚喜大獎"
              className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] px-3.5 py-2.5 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prize-name" className="block text-xs font-bold text-[#C6E4D4]">
              獎品名稱
            </label>
            <input
              id="prize-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：夢幻薑餅屋禮盒"
              className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] px-3.5 py-2.5 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prize-subtitle" className="block text-xs font-bold text-[#C6E4D4]">
              獎品說明（選填）
            </label>
            <input
              id="prize-subtitle"
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="規格或聖誕兌換備註"
              className="w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] px-3.5 py-2.5 text-sm text-[#FFFDF7] placeholder-[#79AD94] focus:border-[#FFE07D] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prize-quantity" className="block text-xs font-bold text-[#C6E4D4]">
              名額數量
            </label>
            <input
              id="prize-quantity"
              type="number"
              min={1}
              max={999}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="font-mono-num w-full rounded-2xl border border-[#FFE07D]/30 bg-[#061A13] px-3.5 py-2.5 text-sm text-[#FFFDF7] focus:border-[#FFE07D] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <fieldset className="flex flex-wrap items-center gap-3">
            <legend className="sr-only">選擇獎項角色徽章</legend>
            <span className="text-xs font-bold text-[#C6E4D4]">聖誕圖騰徽章：</span>
            {(['grand', 'first', 'special'] as EmblemKey[]).map((key) => {
              const asset = EMBLEM_ASSETS[key];
              const selected = emblem === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setEmblem(key)}
                  className={`inline-flex items-center gap-2 rounded-2xl border px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected
                      ? 'border-[#FFE07D] bg-[#C81E32]/90 text-[#FFFDF7]'
                      : 'border-[#FFE07D]/25 bg-[#0A2A1E] text-[#C6E4D4] hover:border-[#FFE07D]/55'
                  }`}
                >
                  <img
                    src={asset.src}
                    alt={asset.alt}
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full object-cover"
                  />
                  {asset.label}
                </button>
              );
            })}
          </fieldset>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-[#FFE27D] to-[#F59E0B] px-5 py-2.5 text-sm font-black text-[#2B1503] transition-transform hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            新增獎項
          </button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-[#F87171]">
            {error}
          </p>
        )}
      </form>

      {/* Prize List Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {prizes.map((prize) => {
          const remaining = getPrizeRemainingCount(prize, winners);
          const isActive = prize.id === activePrizeId;
          const asset = EMBLEM_ASSETS[prize.emblem] || EMBLEM_ASSETS.grand;

          return (
            <div
              key={prize.id}
              data-testid="prize-card"
              className={`gala-surface flex items-center gap-4 rounded-3xl p-4 transition-colors ${
                isActive ? 'border-[#FFE07D]/90 ring-1 ring-[#DC2626]/70' : ''
              }`}
            >
              <img
                src={asset.src}
                alt={asset.alt}
                referrerPolicy="no-referrer"
                className="h-18 w-18 shrink-0 rounded-2xl border-2 border-[#FFE07D]/50 object-cover"
              />

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-bold text-[#FFE07D]">
                  <span>{prize.tier}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">
                    剩餘 {remaining} / {prize.quantity}
                  </span>
                </div>
                <h4 className="mt-1 truncate font-display text-lg font-black text-[#FFFDF7]">
                  {prize.name}
                </h4>
                <p className="mt-0.5 truncate text-xs text-[#C6E4D4]">
                  {prize.subtitle}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectActivePrize(prize.id)}
                    className={`rounded-xl px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#DC2626] text-[#FFFDF7] ring-1 ring-[#FFE07D]/70'
                        : 'border border-[#FFE07D]/35 text-[#FFF3C4] hover:border-[#FFE07D]'
                    }`}
                  >
                    {isActive ? '目前雪球主獎' : '設為雪球主獎'}
                  </button>

                  <div className="inline-flex items-center rounded-xl border border-[#FFE07D]/30 bg-[#061A13]">
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(prize.id, -1)}
                      aria-label={`減少 ${prize.name} 數量`}
                      disabled={prize.quantity <= 1}
                      className="px-2 py-1 text-[#FFE07D] hover:bg-[#124532] disabled:opacity-35 cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span className="px-2 font-mono-num text-xs font-bold text-[#FFFDF7]">
                      {prize.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(prize.id, 1)}
                      aria-label={`增加 ${prize.name} 數量`}
                      className="px-2 py-1 text-[#FFE07D] hover:bg-[#124532] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeletePrize(prize.id)}
                    aria-label={`刪除獎項 ${prize.name}`}
                    disabled={prizes.length <= 1}
                    className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#E5A3AC] hover:bg-[#31121D] hover:text-[#FDA4AF] disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    刪除
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
