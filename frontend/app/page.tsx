'use client';

import { useEffect } from 'react';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BriefForm } from '@/components/BriefForm';

const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

export default function HomePage() {
  useEffect(() => {
    fetch(`${API_URL}/api/health`).catch(() => {});
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--paper)]/90 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 min-h-14 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <Logo subtitle="Budget notebook" />
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center rounded-[var(--radius-s)] bg-[var(--marker)]/60 px-2.5 py-1 text-xs font-medium text-[var(--ink)]">
              Demo data
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Sketchbook drawing intro */}
      <section className="relative min-h-[78vh] grid place-content-center justify-items-center text-center overflow-hidden px-4">
        <svg
          className="sketch-bg absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 1200 700"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          {/* 1. Top-left: Campaign reach & growth trend */}
          <path
            className="sketch-draw"
            pathLength={1}
            style={{ '--d': '0s' } as React.CSSProperties}
            d="M80 90 v115 h170 M105 180 l45 -35 l35 20 l55 -60 m-18 0 h18 v18"
          />
          {/* 2. Top-right: Creator video card & play button */}
          <path
            className="sketch-draw"
            pathLength={1}
            style={{ '--d': '0.9s' } as React.CSSProperties}
            d="M900 90 h190 v120 h-190 z M980 130 l32 20 l-32 20 z M900 230 h110"
          />
          {/* 3. Bottom-left: Rupee coin */}
          <path
            className="sketch-draw"
            pathLength={1}
            style={{ '--d': '1.8s' } as React.CSSProperties}
            d="M120 445 a45 45 0 1 0 1 0 M104 474 h32 M104 487 h32 M116 474 c12 0 14 13 2 18 l-14 0 l22 22"
          />
          {/* 4. Bottom-right: Approved campaign document */}
          <path
            className="sketch-draw"
            pathLength={1}
            style={{ '--d': '2.7s' } as React.CSSProperties}
            d="M930 440 h140 v160 h-140 z M960 480 h80 M960 510 h55 M970 555 l16 16 l34 -36"
          />
        </svg>

        <svg
          className="w-28 h-28 relative mb-4"
          viewBox="0 0 100 100"
          role="img"
          aria-label="Spend It Right mark"
        >
          <path
            className="sketch-draw sketch-mark"
            pathLength={1}
            style={{ '--d': '.6s' } as React.CSSProperties}
            d="M50 12 L80 48 L66 78 H34 L20 48 Z M50 12 V50 M50 56 a4 4 0 1 0 1 0 M35 88 H65"
          />
        </svg>

        <div className="sketch-copy relative max-w-xl space-y-4">
          <h1 className="font-serif font-semibold text-4xl sm:text-5xl tracking-tight text-[var(--ink)]">
            Plan every rupee on a clean page
          </h1>
          <p className="text-base text-[var(--ink-soft)]">
            Enter your campaign brief and fixed budget. Three agents score creators, audit safety,
            and optimize your spend.
          </p>
          <div className="pt-2">
            <a
              href="#start"
              className="inline-flex items-center justify-center h-11 px-6 rounded-[var(--radius-m)] bg-[var(--pencil)] text-[var(--paper)] text-sm font-medium hover:opacity-90 hover:-translate-y-0.5 transition"
            >
              Start a campaign brief
            </a>
          </div>
        </div>
      </section>

      <main id="start" className="max-w-[720px] w-full mx-auto px-4 sm:px-6 pb-20 pt-4">
        <BriefForm />
      </main>
    </div>
  );
}
