'use client';

import Link from 'next/link';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="glass-card rounded-2xl p-8 max-w-md w-full text-center space-y-4">
        <h1 className="font-serif text-3xl text-charcoal">Something went wrong</h1>
        <p className="text-sm text-charcoal/70">{error.message || 'An unexpected error occurred.'}</p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={reset}
            className="px-4 py-2 rounded-lg bg-emerald text-white text-sm font-medium hover:bg-emerald-light transition"
          >
            Try again
          </button>
          <Link
            href="/"
            className="px-4 py-2 rounded-lg border border-champagne/40 text-sm font-medium text-charcoal hover:bg-champagne-soft transition"
          >
            New brief
          </Link>
        </div>
      </div>
    </main>
  );
}
