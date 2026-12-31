# Spend It Right 2027 — Agent 2: Influencer Intel

This repository contains **only Agent 2 (`influencer_intel`)** from the *Spend It Right 2027* hackathon problem statement. It is cleanly decoupled via **Zod JSON contracts** and **ONNX Runtime** so teammates building Trend Scout, Campaign Auditor, Planner, and the Web UI can call it directly as a plain TypeScript function or CLI.

## What Agent 2 Does
Predicts a creator's next-post view count as a **calibrated 80% range** (`low`, `median`, `high`) using:
- **Ratio target**: `y = log((views + 1) / (usual_views + 1))`, where `usual_views` is the median of the creator's latest up to 10 strictly earlier posts. This generalizes across large, small, and unseen creators.
- **Back-conversion**: `views = (usual_views + 1) * exp(y) - 1`.
- **Quantile regression** (`q10`, `q50`, `q90`) exported to ONNX (`models/intel_q10.onnx`, `intel_q50.onnx`, `intel_q90.onnx`).
- **52 past-only features** (24 history/format/timing statistics, 13 scale-normalized same-format-history and lagged-dynamics features, plus 15 additional scale-normalized format-history, dynamics, and posting-cadence features) and optional 6 title-statistics features. The exported model uses a curated title-free subset of 26 scale-normalized features (selected on training-only temporal CV, group/creator CV, and tuning validation), and `with_title_stats` is preferred only if it improves calibrated tuning pinball by ≥1%.
- **Mild shrinkage** (`prediction_shrinkage = 0.90`) of the predicted log-ratio quantiles toward the creator's usual-views baseline (`y = 0`) before CQR calibration, reducing over-confident extrapolation while retaining signal on the larger dataset.
- **Conformalised Quantile Regression (CQR)** on the tuning split targeting ~80% empirical coverage.
- **Strict no-leakage guards** in both Python (`training/features.py`) and TypeScript (`packages/agents/intel/src/features.ts`) that drop any post dated on or after the target date (`planned_post.post_date` when supplied, else `as_of_date`), and never use target-post `likes`.
- **Hard minimum-history guard**: requests with fewer than `min_history_posts` eligible posts are rejected with a clear error instead of returning a meaningless range.

## Repository Layout
```
├── data/
│   ├── raw/                  # Local gitignored CSVs (posts.csv, unseen_creators.csv)
│   └── processed/            # Anonymized dataset.jsonl, prep_summary.json,
│                             # sanitized anon_histories.json, feature_parity.json
├── training/
│   ├── features.py           # Strictly past-only history + planned-post features (52 base + 6 title stats; curated 26-feature model subset)
│   ├── prepare.py            # Anonymize creators (C001..), build temporal splits, parity fixture
│   ├── intel.py              # Variant selection, quantile training, shrinkage, CQR calibration, ONNX export
│   └── evaluate.py           # Held-out temporal & unseen-creator evaluation vs baselines
├── models/                   # Exported ONNX models, metadata.json, parity_fixture.json
├── packages/
│   ├── schemas/src/intel.ts  # Shared Zod input/output contracts
│   └── agents/intel/src/     # TypeScript Agent 2 module + ONNX Runtime inference + CLI
├── tests/
│   ├── test_leakage.py       # Python leakage, parity, CQR math, unicode & privacy tests
│   └── intel.test.ts         # Node.js leakage, feature parity, ONNX parity, guards & Zod tests
└── reports/
    ├── evaluation_report.md  # Honest evaluation metrics & judge disclosure
    └── evaluation_report.json
```

## Quick Start

### 1. Retrain on a New Dataset
Replace `data/raw/posts.csv` (and optionally `data/raw/unseen_creators.csv`), then run:
```powershell
.venv\Scripts\python.exe training\prepare.py
.venv\Scripts\python.exe training\intel.py
.venv\Scripts\python.exe training\evaluate.py
```

### 2. Run Automated Tests (Leakage + Python/Node Feature & ONNX Parity + Zod Contract + Guards)
```powershell
.venv\Scripts\python.exe -m pytest tests\test_leakage.py -v
npm run test:node
```

> **API note:** `as_of_date` in the output echoes the request's `as_of_date`. When `planned_post.post_date` is supplied, features are computed strictly relative to that planned date and it is returned as `target_post_date`. Requests with zero eligible history are rejected.

### 3. Run the Agent 2 CLI Demo
```powershell
npm run demo
```

### 4. Plug Into Your Teammates' Planner / API
```ts
import { InfluencerIntelAgent } from "./dist/packages/agents/intel/src/index.js";

const agent = await InfluencerIntelAgent.load("./models");
const prediction = await agent.predict({
  as_of_date: "2026-10-01T12:00:00Z",
  creator_id: "C001",
  followers: 85000,
  past_posts: [
    { post_date: "2026-09-10T12:00:00Z", title: "Example", views: 21000, duration_s: 420, is_short: 0 }
  ],
  planned_post: { topic: "summer skincare", duration_s: 480, is_short: 0 }
});
```

## Required Disclosure for Judges
- `followers` and `views` in the provided CSV are **single static crawl-time snapshots** (`collected_at` = `2026-12-23`), not historical weekly time series. Older posts had more time to accumulate views than newer posts.
- Target-post `likes` are **never** used as features.
- Creator names are hidden from all submitted reports, models, and JSON outputs (anonymized to `C001`..`C134`; raw CSVs and mapping JSON are gitignored). Creator names/IDs are also redacted from titles in `data/processed/anon_histories.json`.
- **Evaluation honesty:** the calibrated 80% intervals reach ~79.9% (seen test), ~78.5% (unseen same-window), and ~78.8% (unseen all-dates) coverage. The median model beats the usual-views baseline on every evaluated slice: seen test MAE (`0.8345` vs `0.9136`), unseen same-window (`0.8811` vs `1.0520`), and unseen all-dates (`0.8479` vs `0.9450`). The unseen holdout has 20 creators (18 in the same window), but treat it as a stress test rather than a guaranteed generalization estimate. See `reports/evaluation_report.md`.
