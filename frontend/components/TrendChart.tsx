'use client';

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import type { Topic } from '@/lib/types';

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg bg-[#1D2430] border border-[#3457D5] px-3 py-2 text-xs text-white shadow-lg">
      <div className="font-semibold text-white">{label}</div>
      <div className="text-white/90 mt-0.5 tabular-nums">
        Recent posts (8w): <span className="font-semibold text-white">{payload[0].value}</span>
      </div>
    </div>
  );
}

export function TrendChart({ topics }: { topics: Topic[] }) {
  if (!topics || topics.length === 0) return null;

  return (
    <section className="sketch-card p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="font-serif font-semibold text-xl sm:text-2xl text-[var(--ink)]">
          Trending topics
        </h2>
        <p className="text-xs text-[var(--ink-soft)]">
          Recent 8-week post volume before as-of date.
        </p>
      </div>

      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={topics} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--ink-soft)', fontSize: 12 }}
              axisLine={{ stroke: 'var(--line)' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: 'var(--ink-soft)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip cursor={{ fill: 'var(--surface)' }} content={<CustomTooltip />} />
            <Bar dataKey="recent_posts_8w" name="Recent posts (8w)" radius={[4, 4, 0, 0]}>
              {topics.map((t, idx) => (
                <Cell
                  key={t.topic_id}
                  fill={idx === 0 ? '#3457D5' : idx < 3 ? '#5E7CE2' : '#9AA3B5'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
