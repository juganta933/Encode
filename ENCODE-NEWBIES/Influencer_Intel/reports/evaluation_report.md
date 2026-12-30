# Influencer Intel (Agent 2) — Temporal Evaluation Report

- **Model version**: `intel-q-4`
- **Algorithm**: `lightgbm_quantile`
- **Feature mode**: `no_content` (26 features)
- **Conformal adjustment (`q_hat`)**: `0.13232` (target interval: 80%)
- **Prediction shrinkage (`s`)**: `0.90` (log-ratio quantiles scaled toward `y = 0`, the usual-views baseline, before CQR)
- **Train cutoff**: `2026-07-01T00:00:00+00:00` | **Tune cutoff**: `2026-09-15T00:00:00+00:00`

## Metrics Summary (Held-Out Test & Unseen Creators)

| Slice | Posts | Creators | Model MAE(y) | Usual Baseline MAE(y) | Last-3 Baseline MAE(y) | Avg Pinball | Raw Cov | Calibrated Cov (80%) | Spearman(y) | Spearman(views) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| seen_test | 3265 | 101 | 0.8345 | 0.9136 | 1.0750 | 0.2716 | 74.9% | **79.9%** | 0.348 | 0.844 |
| unseen_test (same window) | 401 | 18 | 0.8811 | 1.0520 | 1.2848 | 0.2873 | 74.6% | **78.5%** | 0.499 | 0.787 |
| unseen_all (all dates) | 2989 | 20 | 0.8479 | 0.9450 | 1.1422 | 0.2772 | 73.6% | **78.8%** | 0.367 | 0.888 |

## Key Limitations & Leakage Disclosure (For Judges)

- Static crawl snapshot collected 2026-12-23 13:18:18.073913+00:00 to 2026-12-23 15:53:37.948020+00:00. followers and views are crawl-time snapshots (potential leakage flagged for judges); target-post likes are never used.
- Creator names are hidden from all submitted reports and outputs (anonymized IDs `C001..C134`); titles in `anon_histories.json` are scrubbed of raw names/IDs.
- Target-post `likes` and future posts are strictly excluded (enforced by automated leakage tests).
- This evaluation compares against the `y = 0` usual-views baseline and a last-3-post mean baseline in `y` space.
- The title-free curated feature subset, regularization settings, and prediction shrinkage were selected using training-only rolling temporal cross-validation, group (creator) cross-validation, and the tuning split; the held-out temporal/unseen test slices are not used for feature or hyperparameter selection.
- The `unseen_creators` holdout contains creators never used in training or calibration (18 creators in the same window with 401 posts, 2989 posts overall across 20 creators), so those slices remain a small-sample stress test. The model beats the trivial baseline there on these slices, but coverage is not subgroup-conditional and small-subgroup coverage can vary (e.g., unseen same-window calibrated coverage is 78.5%).
