'use client';

import type { Allocation } from '@/lib/types';
import { formatInr } from '@/lib/format';

const SEGMENT_COLORS = [
  'bg-[#3457D5]',
  'bg-[#4F6FE0]',
  'bg-[#6D88E8]',
  'bg-[#223C9E]',
  'bg-[#8AA2FF]',
  'bg-[#3B4C7A]',
  'bg-[#5D70A8]',
];

export function BudgetBar({
  budgetInr,
  spentInr,
  unspentInr,
  allocations,
  onSelectCreator,
}: {
  budgetInr: number;
  spentInr: number;
  unspentInr: number;
  allocations: Allocation[];
  onSelectCreator: (creator: Allocation) => void;
}) {
  const spentPct = budgetInr > 0 ? Math.round((spentInr / budgetInr) * 100) : 0;

  return (
    <section className="sketch-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-serif font-semibold text-xl sm:text-2xl text-[var(--ink)]">
            Budget allocation
          </h2>
          <p className="text-xs text-[var(--ink-soft)]">
            {allocations.length} creator{allocations.length === 1 ? '' : 's'} selected · {spentPct}% allocated
          </p>
        </div>
        <div className="text-right tabular-nums">
          <div className="text-lg font-semibold text-[var(--ink)]">{formatInr(spentInr)}</div>
          <div className="text-xs text-[var(--ink-soft)]">
            of {formatInr(budgetInr)} · {formatInr(unspentInr)} unspent
          </div>
        </div>
      </div>

      <div
        className="h-7 w-full rounded-[var(--radius-s)] overflow-hidden flex border border-[var(--line)] bg-[var(--surface)]"
        role="img"
        aria-label={`Budget bar: ${formatInr(spentInr)} spent of ${formatInr(budgetInr)}`}
      >
        {allocations.map((a, idx) => {
          const widthPct = budgetInr > 0 ? (a.cost_inr / budgetInr) * 100 : 0;
          return (
            <button
              key={a.creator_id}
              type="button"
              onClick={() => onSelectCreator(a)}
              title={`${a.name}: ${formatInr(a.cost_inr)} (${a.posts} post${a.posts > 1 ? 's' : ''})`}
              style={{ width: `${widthPct}%` }}
              className={`${SEGMENT_COLORS[idx % SEGMENT_COLORS.length]} h-full border-r border-[var(--paper)]/50 last:border-r-0 hover:opacity-80 transition focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--paper)]`}
            />
          );
        })}
        {unspentInr > 0 && (
          <div
            style={{ width: `${budgetInr > 0 ? (unspentInr / budgetInr) * 100 : 0}%` }}
            title={`Unspent: ${formatInr(unspentInr)}`}
            className="h-full hatched-unspent"
          />
        )}
      </div>

      <div className="flex flex-wrap gap-3 pt-1">
        {allocations.map((a, idx) => (
          <button
            key={a.creator_id}
            type="button"
            onClick={() => onSelectCreator(a)}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-soft)] hover:text-[var(--pencil)] transition"
          >
            <span className={`w-2.5 h-2.5 rounded-[2px] ${SEGMENT_COLORS[idx % SEGMENT_COLORS.length]}`} />
            <span>{a.name}</span>
          </button>
        ))}
        {unspentInr > 0 && (
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-soft)]">
            <span className="w-2.5 h-2.5 rounded-[2px] border border-[var(--line)] hatched-unspent" />
            <span>Unspent</span>
          </span>
        )}
      </div>
    </section>
  );
}
