import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="glass-card rounded-2xl p-8 max-w-md w-full text-center space-y-4">
        <h1 className="font-serif text-3xl text-charcoal">Page not found</h1>
        <p className="text-sm text-charcoal/65">
          The page you are looking for does not exist.
        </p>
        <Link
          href="/"
          className="inline-block rounded-xl bg-emerald px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-light transition"
        >
          Back to Brief
        </Link>
      </div>
    </main>
  );
}
