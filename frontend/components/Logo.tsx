import Link from 'next/link';

export function Logo({ subtitle }: { subtitle?: string }) {
  return (
    <Link href="/" className="inline-flex items-center gap-3 group focus:outline-none">
      <div className="w-9 h-9 rounded-[var(--radius-m)] border border-[var(--line)] bg-[var(--surface)] flex items-center justify-center group-hover:border-[var(--pencil)] transition">
        <svg width="22" height="22" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <path
            d="M50 12 L80 48 L66 78 H34 L20 48 Z"
            fill="var(--pencil)"
            stroke="var(--pencil)"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="56" r="6" fill="var(--paper)" />
          <path
            d="M35 88 H65"
            stroke="var(--pencil)"
            strokeWidth="6"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div>
        <div className="font-serif font-semibold text-xl leading-none tracking-tight text-[var(--ink)] group-hover:text-[var(--pencil)] transition">
          Spend It Right
        </div>
        {subtitle && (
          <div className="text-xs text-[var(--ink-soft)] mt-0.5">{subtitle}</div>
        )}
      </div>
    </Link>
  );
}
