'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, AlertCircle, RotateCcw, Loader2, CheckCircle2 } from 'lucide-react';
import { ApiError, createBrief, createPlan } from '@/lib/api';
import { formatInr } from '@/lib/format';
import { TopicInput } from './TopicInput';

const BUDGET_PRESETS = [
  { label: '₹5 Lakh', value: 500_000 },
  { label: '₹10 Lakh', value: 1_000_000 },
  { label: '₹15 Lakh', value: 1_500_000 },
  { label: '₹25 Lakh', value: 2_500_000 },
];

export function BriefForm() {
  const router = useRouter();
  const [brand, setBrand] = useState('SunSafe');
  const [product, setProduct] = useState('Daily-use sunscreen');
  const [briefText, setBriefText] = useState(
    'Reach young first-time buyers looking for lightweight daily sun protection.'
  );
  const [topics, setTopics] = useState<string[]>(['skincare', 'beauty']);
  const [avoid, setAvoid] = useState<string[]>(['medical claim']);
  const [budgetInr, setBudgetInr] = useState<string>('1000000');

  const [submitting, setSubmitting] = useState(false);
  const [waitStep, setWaitStep] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<{ message: string; canRetry: boolean } | null>(null);

  useEffect(() => {
    if (!submitting) {
      setWaitStep(0);
      setElapsedSec(0);
      return;
    }
    const t1 = setTimeout(() => setWaitStep(1), 1000);
    const t2 = setTimeout(() => setWaitStep(2), 2600);
    const t3 = setTimeout(() => setWaitStep(3), 5000);
    const t4 = setTimeout(() => setWaitStep(4), 18000);
    const ticker = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
      clearInterval(ticker);
    };
  }, [submitting]);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!brand.trim()) errs.brand = 'Brand name is required.';
    if (!product.trim()) errs.product = 'Product name is required.';
    if (!briefText.trim()) errs.briefText = 'Campaign description is required.';
    if (topics.length === 0) errs.topics = 'Add at least one topic (e.g. skincare).';
    const num = Number(budgetInr);
    if (!Number.isInteger(num) || num <= 0) {
      errs.budgetInr = 'Enter a positive whole-rupee budget.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const submitBrief = async () => {
    if (!validate()) return;
    setSubmitting(true);
    setServerError(null);

    try {
      const brief = await createBrief({
        brand: brand.trim(),
        product: product.trim(),
        brief_text: briefText.trim(),
        topics,
        avoid,
        budget_inr: Number(budgetInr),
      });
      const plan = await createPlan(brief.id);
      try {
        sessionStorage.removeItem('spenditright_chat_messages');
      } catch {
        // ignore
      }
      router.push(`/plans/${plan.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422 || err.status === 400) {
          setServerError({ message: err.message, canRetry: false });
        } else {
          setServerError({
            message: err.message ? `Couldn't build the plan: ${err.message}` : "Couldn't build the plan. Try again.",
            canRetry: true,
          });
        }
      } else {
        setServerError({ message: "Couldn't build the plan. Try again.", canRetry: true });
      }
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitBrief();
  };

  const parsedBudget = Number(budgetInr);

  return (
    <>
      {submitting && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 backdrop-blur-sm"
        >
          <div className="sketch-card p-6 sm:p-8 max-w-md w-full space-y-5 shadow-xl">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
                  <span className="absolute inset-0 rounded-full border-2 border-[var(--pencil)]/25 animate-ping" />
                  <span className="absolute inset-1 rounded-full border-2 border-t-[var(--pencil)] border-r-transparent border-b-transparent border-l-transparent animate-spin" />
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 3L18.5 11L15.5 18.5H8.5L5.5 11L12 3Z"
                      stroke="var(--pencil)"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <circle cx="12" cy="13" r="1.5" fill="var(--pencil)" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-serif font-semibold text-2xl text-[var(--ink)]">
                    Building your plan…
                  </h3>
                  <p className="text-xs text-[var(--ink-soft)]">
                    3 agents + HiGHS optimizer · {elapsedSec}s elapsed
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold tabular-nums text-[var(--pencil)]">
                {Math.min(95, (waitStep + 1) * 19)}%
              </span>
            </div>

            <div className="h-1.5 w-full rounded-full bg-[var(--surface)] overflow-hidden border border-[var(--line)]">
              <div
                className="h-full bg-[var(--pencil)] transition-all duration-700 ease-out"
                style={{ width: `${Math.min(95, (waitStep + 1) * 19)}%` }}
              />
            </div>

            <div className="space-y-2 text-left">
              {[
                { name: 'Brief & History', desc: 'Loading historical posts before as-of date' },
                { name: 'Trend Scout', desc: 'Analyzing 30 topic domains & momentum' },
                { name: 'Influencer Intel', desc: 'Predicting 80% view ranges (ONNX)' },
                { name: 'Campaign Auditor', desc: 'Checking trust, safety & brief fit' },
                { name: 'HiGHS Optimizer', desc: 'Allocating fixed rupee budget' },
              ].map((step, idx) => {
                const done = waitStep > idx;
                const active = waitStep === idx;
                return (
                  <div
                    key={step.name}
                    className={`flex items-center justify-between gap-3 rounded-[var(--radius-m)] px-3 py-2 border transition-all duration-300 ${
                      active
                        ? 'border-[var(--pencil)] bg-[var(--pencil)]/5'
                        : done
                          ? 'border-[var(--line)] bg-[var(--surface)]/60'
                          : 'border-transparent opacity-55'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--pencil)] shrink-0" />
                      ) : active ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--pencil)] shrink-0" />
                      ) : (
                        <span className="w-4 h-4 rounded-full border border-[var(--line)] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--ink)]">{step.name}</div>
                        <div className="text-[11px] text-[var(--ink-soft)] truncate">{step.desc}</div>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-[var(--radius-s)] shrink-0 ${
                        done
                          ? 'bg-[var(--pencil)]/10 text-[var(--pencil)]'
                          : active
                            ? 'bg-[var(--pencil)] text-[var(--paper)] animate-pulse'
                            : 'bg-[var(--surface)] text-[var(--ink-soft)]'
                      }`}
                    >
                      {done ? 'Done' : active ? 'Running' : 'Queued'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <form onSubmit={handleSubmit} className="sketch-card p-6 sm:p-8 space-y-6">
      <div className="border-b border-[var(--line)] pb-4">
        <h2 className="font-serif font-semibold text-2xl sm:text-3xl text-[var(--ink)]">
          Campaign brief
        </h2>
        <p className="text-sm text-[var(--ink-soft)] mt-1">
          Define your product, target topics, exclusions, and fixed rupee budget.
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="rounded-[var(--radius-m)] border border-[#B3261E]/40 bg-[#B3261E]/5 p-4 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-[#B3261E]">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{serverError.message}</span>
          </div>
          {serverError.canRetry && (
            <button
              type="button"
              onClick={submitBrief}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-[var(--radius-s)] bg-[#B3261E] text-white hover:opacity-90 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Try again
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <label htmlFor="brand" className="block text-[13px] font-medium text-[var(--ink-soft)]">
            Brand
          </label>
          <input
            id="brand"
            type="text"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className={`w-full rounded-[var(--radius-m)] bg-[var(--paper)] px-3.5 py-2 text-sm text-[var(--ink)] border transition focus:outline-none focus:border-[var(--pencil)] ${
              fieldErrors.brand ? 'border-[#B3261E]' : 'border-[var(--line)] hover:border-[var(--ink-soft)]/50'
            }`}
            placeholder="e.g. SunSafe"
          />
          {fieldErrors.brand && <p className="text-xs text-[#B3261E]">{fieldErrors.brand}</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="product" className="block text-[13px] font-medium text-[var(--ink-soft)]">
            Product
          </label>
          <input
            id="product"
            type="text"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            className={`w-full rounded-[var(--radius-m)] bg-[var(--paper)] px-3.5 py-2 text-sm text-[var(--ink)] border transition focus:outline-none focus:border-[var(--pencil)] ${
              fieldErrors.product ? 'border-[#B3261E]' : 'border-[var(--line)] hover:border-[var(--ink-soft)]/50'
            }`}
            placeholder="e.g. Daily-use sunscreen"
          />
          {fieldErrors.product && <p className="text-xs text-[#B3261E]">{fieldErrors.product}</p>}
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="brief_text" className="block text-[13px] font-medium text-[var(--ink-soft)]">
          Campaign description
        </label>
        <textarea
          id="brief_text"
          rows={3}
          value={briefText}
          onChange={(e) => setBriefText(e.target.value)}
          className={`w-full rounded-[var(--radius-m)] bg-[var(--paper)] px-3.5 py-2 text-sm text-[var(--ink)] border transition focus:outline-none focus:border-[var(--pencil)] ${
            fieldErrors.briefText ? 'border-[#B3261E]' : 'border-[var(--line)] hover:border-[var(--ink-soft)]/50'
          }`}
          placeholder="Who are you trying to reach and what matters most?"
        />
        {fieldErrors.briefText && <p className="text-xs text-[#B3261E]">{fieldErrors.briefText}</p>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <TopicInput
          id="topics"
          label="Topics"
          placeholder="Type a topic and press Enter"
          values={topics}
          onChange={setTopics}
          hint="At least one topic is required."
          error={fieldErrors.topics}
        />
        <TopicInput
          id="avoid"
          label="Things to avoid"
          placeholder="e.g. medical claim"
          values={avoid}
          onChange={setAvoid}
          hint="Creators matching these terms are excluded."
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="budget_inr" className="block text-[13px] font-medium text-[var(--ink-soft)]">
            Fixed budget (INR)
          </label>
          {Number.isFinite(parsedBudget) && parsedBudget > 0 && (
            <span className="text-xs font-medium text-[var(--pencil)] tabular-nums">
              {formatInr(parsedBudget)}
            </span>
          )}
        </div>
        <input
          id="budget_inr"
          type="number"
          min={1}
          step={1}
          value={budgetInr}
          onChange={(e) => setBudgetInr(e.target.value)}
          className={`w-full rounded-[var(--radius-m)] bg-[var(--paper)] px-3.5 py-2 text-sm text-[var(--ink)] tabular-nums border transition focus:outline-none focus:border-[var(--pencil)] ${
            fieldErrors.budgetInr ? 'border-[#B3261E]' : 'border-[var(--line)] hover:border-[var(--ink-soft)]/50'
          }`}
        />
        {fieldErrors.budgetInr && <p className="text-xs text-[#B3261E]">{fieldErrors.budgetInr}</p>}

        <div className="flex flex-wrap gap-2 pt-1">
          {BUDGET_PRESETS.map((preset) => (
            <button
              key={preset.value}
              type="button"
              onClick={() => setBudgetInr(String(preset.value))}
              className={`text-xs px-3 py-1.5 rounded-[var(--radius-s)] border transition ${
                Number(budgetInr) === preset.value
                  ? 'bg-[var(--pencil)] text-[var(--paper)] border-[var(--pencil)]'
                  : 'bg-[var(--surface)] text-[var(--ink-soft)] border-[var(--line)] hover:border-[var(--pencil)] hover:text-[var(--ink)]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="pt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)]">
        <p className="text-xs text-[var(--ink-soft)]">
          All numbers come from the scoring agents and HiGHS optimizer.
        </p>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-[var(--radius-m)] bg-[var(--pencil)] px-5 h-10 text-sm font-medium text-[var(--paper)] hover:opacity-90 hover:-translate-y-0.5 disabled:opacity-60 disabled:translate-y-0 disabled:cursor-not-allowed transition"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {submitting ? 'Building your plan...' : 'Build plan'}
          {!submitting && <ArrowRight className="w-4 h-4" />}
        </button>
      </div>
    </form>
    </>
  );
}
