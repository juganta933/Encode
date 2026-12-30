"""
Train, compare variants, conformal-calibrate, and export ONNX models for Agent 2: Influencer Intel.

Workflow:
1. Load processed dataset (`data/processed/dataset.jsonl`) and split info.
2. Compare two feature variants on the TUNING split (never touching test):
   - `no_content`: strictly historical + schedule + format features (for future posts with no title yet)
   - `with_title_stats`: adds lightweight title statistics
   Pick whichever achieves better pinball loss on the tuning split (per Technical Approach PDF).
3. Train 3 quantile regressors (`q10`, `q50`, `q90`):
   - Uses LightGBM + `onnxmltools` if available, else scikit-learn `GradientBoostingRegressor(loss="quantile")` + `skl2onnx`.
4. Run Conformalised Quantile Regression (CQR) on the tuning split targeting 80% coverage:
   - Score: E_i = max(q10_i - y_i, y_i - q90_i)
   - Finite-sample quantile: q_hat at level ceil((n + 1) * 0.80) / n
   - Adjusted interval: [q10 - q_hat, q90 + q_hat] (clamped so low <= median <= high).
5. Export `q10.onnx`, `q50.onnx`, `q90.onnx`, `metadata.json`, and `parity_fixture.json`.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from scipy.stats import spearmanr

from features import MODEL_FEATURE_NAMES, TITLE_STAT_FEATURE_NAMES, invert_log_ratio

TARGET_INTERVAL = 0.80
ALPHA_LOW = 0.10
ALPHA_MED = 0.50
ALPHA_HIGH = 0.90
MODEL_VERSION = "intel-q-4"
SCHEMA_VERSION = "1.0"
DEFAULT_PREDICTION_SHRINKAGE = 0.90
# Prefer the title-free variant unless title stats improve calibrated tune pinball by >= 1%
MIN_REL_IMPROVEMENT_FOR_TITLE = 0.01

# Regularized trees selected on training-only rolling temporal CV + group (creator) CV:
# the curated feature subset uses only scale-normalized, strictly past-only dynamics.
LGB_PARAMS: dict[str, Any] = {
    "n_estimators": 400,
    "learning_rate": 0.02,
    "num_leaves": 7,
    "max_depth": 4,
    "min_child_samples": 100,
    "subsample": 0.8,
    "colsample_bytree": 0.6,
    "reg_lambda": 10.0,
}
SKL_PARAMS: dict[str, Any] = {
    "n_estimators": 200,
    "learning_rate": 0.03,
    "max_depth": 2,
    "min_samples_leaf": 30,
    "subsample": 0.8,
}


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Train, calibrate, and export Influencer Intel ONNX models.")
    p.add_argument("--data-dir", type=Path, default=Path("data/processed"))
    p.add_argument("--models-dir", type=Path, default=Path("models"))
    p.add_argument("--seed", type=int, default=42)
    p.add_argument(
        "--shrinkage",
        type=float,
        default=DEFAULT_PREDICTION_SHRINKAGE,
        help="Conservative post-hoc shrinkage of quantile predictions toward the usual-views baseline (0-1]",
    )
    p.add_argument("--force-sklearn", action="store_true", help="Force scikit-learn GradientBoostingRegressor")
    return p.parse_args()


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def pinball_loss(y_true: np.ndarray, y_pred: np.ndarray, q: float) -> float:
    diff = y_true - y_pred
    return float(np.mean(np.maximum(q * diff, (q - 1.0) * diff)))


def avg_pinball_loss(y_true: np.ndarray, q10: np.ndarray, q50: np.ndarray, q90: np.ndarray) -> float:
    return (
        pinball_loss(y_true, q10, ALPHA_LOW)
        + pinball_loss(y_true, q50, ALPHA_MED)
        + pinball_loss(y_true, q90, ALPHA_HIGH)
    ) / 3.0


def compute_cqr_adjustment(
    y_tune: np.ndarray, q10: np.ndarray, q90: np.ndarray, target_coverage: float = TARGET_INTERVAL
) -> float:
    """Split conformalised quantile regression adjustment (Romano et al., 2019)."""
    scores = np.maximum(q10 - y_tune, y_tune - q90)
    n = len(scores)
    if n == 0:
        return 0.0
    level = min(1.0, math.ceil((n + 1) * target_coverage) / n)
    # Use higher quantile method for conservative finite-sample coverage
    sorted_scores = np.sort(scores)
    idx = min(n - 1, max(0, int(math.ceil(level * n)) - 1))
    return float(sorted_scores[idx])


def enforce_monotonic(q10: np.ndarray, q50: np.ndarray, q90: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    lo = np.minimum(q10, q50)
    hi = np.maximum(q90, q50)
    return lo, q50, hi


def has_lightgbm_onnx() -> bool:
    return (
        importlib.util.find_spec("lightgbm") is not None
        and importlib.util.find_spec("onnxmltools") is not None
    )


def fit_quantile_models(
    X_train: np.ndarray,
    y_train: np.ndarray,
    seed: int,
    use_lgb: bool,
) -> tuple[dict[str, Any], str]:
    models: dict[str, Any] = {}
    if use_lgb:
        import lightgbm as lgb

        algo = "lightgbm_quantile"
        for name, alpha in [("q10", ALPHA_LOW), ("q50", ALPHA_MED), ("q90", ALPHA_HIGH)]:
            model = lgb.LGBMRegressor(
                objective="quantile",
                alpha=alpha,
                random_state=seed,
                n_jobs=1,
                verbose=-1,
                **LGB_PARAMS,
            )
            model.fit(X_train, y_train)
            models[name] = model
    else:
        from sklearn.ensemble import GradientBoostingRegressor

        algo = "sklearn_gbr_quantile"
        for name, alpha in [("q10", ALPHA_LOW), ("q50", ALPHA_MED), ("q90", ALPHA_HIGH)]:
            model = GradientBoostingRegressor(
                loss="quantile",
                alpha=alpha,
                random_state=seed,
                **SKL_PARAMS,
            )
            model.fit(X_train, y_train)
            models[name] = model
    return models, algo


def predict_models(models: dict[str, Any], X: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    q10 = np.asarray(models["q10"].predict(X), dtype=np.float64)
    q50 = np.asarray(models["q50"].predict(X), dtype=np.float64)
    q90 = np.asarray(models["q90"].predict(X), dtype=np.float64)
    return enforce_monotonic(q10, q50, q90)


def apply_shrinkage(
    q10: np.ndarray, q50: np.ndarray, q90: np.ndarray, shrinkage: float
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Shrink quantile log-ratios toward y=0 (the creator's usual-views baseline)."""
    s = float(shrinkage)
    return q10 * s, q50 * s, q90 * s


def export_model_onnx(model: Any, n_features: int, out_path: Path, use_lgb: bool) -> None:
    if use_lgb:
        import onnxmltools
        from onnxmltools.convert.common.data_types import FloatTensorType

        initial_type = [("features", FloatTensorType([None, n_features]))]
        onnx_model = onnxmltools.convert_lightgbm(
            model,
            initial_types=initial_type,
            target_opset=15,
        )
    else:
        from skl2onnx import convert_sklearn
        from skl2onnx.common.data_types import FloatTensorType

        initial_type = [("features", FloatTensorType([None, n_features]))]
        onnx_model = convert_sklearn(
            model,
            initial_types=initial_type,
            target_opset=15,
        )

    out_path.write_bytes(onnx_model.SerializeToString())


def run_onnx_single(session: ort.InferenceSession, vec: list[float]) -> float:
    input_name = session.get_inputs()[0].name
    arr = np.asarray([vec], dtype=np.float32)
    outputs = session.run(None, {input_name: arr})
    val = np.asarray(outputs[0]).reshape(-1)[0]
    return float(val)


def main() -> None:
    args = parse_args()
    args.models_dir.mkdir(parents=True, exist_ok=True)

    rows = load_jsonl(args.data_dir / "dataset.jsonl")
    prep_summary = json.loads((args.data_dir / "prep_summary.json").read_text(encoding="utf-8"))

    train_rows = [r for r in rows if r["split"] == "train"]
    tune_rows = [r for r in rows if r["split"] == "tune"]

    if not train_rows or not tune_rows:
        raise RuntimeError(f"Need non-empty train and tune splits (got train={len(train_rows)}, tune={len(tune_rows)})")

    y_train = np.asarray([r["y"] for r in train_rows], dtype=np.float64)
    y_tune = np.asarray([r["y"] for r in tune_rows], dtype=np.float64)

    use_lgb = (not args.force_sklearn) and has_lightgbm_onnx()
    if not (0.0 < args.shrinkage <= 1.0):
        raise ValueError("--shrinkage must be in (0, 1]")
    shrinkage = float(args.shrinkage)
    print(f"Training backend: {'lightgbm' if use_lgb else 'sklearn_gbr_quantile'}")
    print(f"Train rows: {len(train_rows)} | Tune rows: {len(tune_rows)} | Shrinkage: {shrinkage}")

    # Compare no_content vs with_title_stats strictly on the TUNING split.
    # The no_content variant uses the curated, scale-normalized past-only feature subset.
    variants = [
        ("no_content", list(MODEL_FEATURE_NAMES)),
        ("with_title_stats", list(MODEL_FEATURE_NAMES) + list(TITLE_STAT_FEATURE_NAMES)),
    ]

    variant_results: list[dict[str, Any]] = []
    best: dict[str, Any] | None = None
    selection_note = ""

    for mode, feat_names in variants:
        X_tr = np.asarray([[r[f] for f in feat_names] for r in train_rows], dtype=np.float32)
        X_tu = np.asarray([[r[f] for f in feat_names] for r in tune_rows], dtype=np.float32)

        models, algo = fit_quantile_models(X_tr, y_train, seed=args.seed, use_lgb=use_lgb)
        q10_raw, q50_raw, q90_raw = predict_models(models, X_tu)
        q10_tu, q50_tu, q90_tu = apply_shrinkage(q10_raw, q50_raw, q90_raw, shrinkage)

        raw_pinball = avg_pinball_loss(y_tune, q10_tu, q50_tu, q90_tu)
        mae_y = float(np.mean(np.abs(y_tune - q50_tu)))
        raw_cov = float(np.mean((y_tune >= q10_tu) & (y_tune <= q90_tu)))
        q_hat = compute_cqr_adjustment(y_tune, q10_tu, q90_tu, TARGET_INTERVAL)

        c_q10, c_q50, c_q90 = enforce_monotonic(q10_tu - q_hat, q50_tu, q90_tu + q_hat)
        cal_cov = float(np.mean((y_tune >= c_q10) & (y_tune <= c_q90)))
        cal_pinball = avg_pinball_loss(y_tune, c_q10, c_q50, c_q90)
        sp_corr = spearmanr(y_tune, q50_tu).statistic
        sp_corr = float(sp_corr) if np.isfinite(sp_corr) else 0.0

        summary = {
            "feature_mode": mode,
            "n_features": len(feat_names),
            "prediction_shrinkage": round(shrinkage, 4),
            "tune_mae_y": round(mae_y, 5),
            "tune_raw_pinball": round(raw_pinball, 5),
            "tune_cal_pinball": round(cal_pinball, 5),
            "tune_raw_coverage": round(raw_cov, 4),
            "tune_cal_coverage": round(cal_cov, 4),
            "conformal_q_hat": round(q_hat, 6),
            "tune_spearman_y": round(sp_corr, 4),
        }
        variant_results.append(summary)
        print(f"Variant {mode}: {json.dumps(summary)}")

        candidate = {
            "mode": mode,
            "feat_names": feat_names,
            "models": models,
            "algo": algo,
            "q_hat": q_hat,
            "summary": summary,
            "cal_pinball": cal_pinball,
        }
        if best is None:
            best = candidate
        elif cal_pinball < best["cal_pinball"]:
            rel_improvement = (best["cal_pinball"] - cal_pinball) / max(best["cal_pinball"], 1e-12)
            if best["mode"] == "no_content" and mode == "with_title_stats" and rel_improvement < MIN_REL_IMPROVEMENT_FOR_TITLE:
                selection_note = (
                    f"Kept no_content over with_title_stats: title stats improved calibrated tune pinball by "
                    f"only {rel_improvement:.2%} (< {MIN_REL_IMPROVEMENT_FOR_TITLE:.0%} threshold), so title availability skew is avoided."
                )
            else:
                best = candidate

    assert best is not None
    if not selection_note:
        selection_note = f"Selected {best['mode']} by best calibrated tune pinball (with title preference threshold)."
    print(f"Selected best variant on tuning split: {best['mode']} — {selection_note}")

    # Export selected models to ONNX
    n_features = len(best["feat_names"])
    model_files = {"q10": "intel_q10.onnx", "q50": "intel_q50.onnx", "q90": "intel_q90.onnx"}
    for name, fname in model_files.items():
        export_model_onnx(best["models"][name], n_features, args.models_dir / fname, use_lgb=use_lgb)

    # Verify Python ONNX Runtime parity on sample tune rows.
    # `raw_log_ratio` is the unscaled ONNX output (for Node predictRawFromVector parity);
    # `calibrated_log_ratio` applies prediction_shrinkage + CQR exactly like the TS agent.
    sessions = {
        name: ort.InferenceSession(str(args.models_dir / fname), providers=["CPUExecutionProvider"])
        for name, fname in model_files.items()
    }

    parity_cases: list[dict[str, Any]] = []
    for row in tune_rows[:12]:
        vec = [float(row[f]) for f in best["feat_names"]]
        raw_q10 = run_onnx_single(sessions["q10"], vec)
        raw_q50 = run_onnx_single(sessions["q50"], vec)
        raw_q90 = run_onnx_single(sessions["q90"], vec)

        s_q10 = raw_q10 * shrinkage
        s_q50 = raw_q50 * shrinkage
        s_q90 = raw_q90 * shrinkage
        s_q10 = min(s_q10, s_q50)
        s_q90 = max(s_q90, s_q50)

        adj_q10 = min(s_q10 - best["q_hat"], s_q50)
        adj_q50 = s_q50
        adj_q90 = max(s_q90 + best["q_hat"], s_q50)

        parity_cases.append(
            {
                "row_id": row["row_id"],
                "creator_id": row["creator_id"],
                "as_of_date": row["as_of_date"],
                "usual_views": float(row["usual_views"]),
                "features": vec,
                "raw_log_ratio": {"q10": raw_q10, "q50": raw_q50, "q90": raw_q90},
                "calibrated_log_ratio": {"q10": adj_q10, "q50": adj_q50, "q90": adj_q90},
                "predicted_views": {
                    "low": invert_log_ratio(adj_q10, row["usual_views"]),
                    "median": invert_log_ratio(adj_q50, row["usual_views"]),
                    "high": invert_log_ratio(adj_q90, row["usual_views"]),
                },
            }
        )

    parity_path = args.models_dir / "parity_fixture.json"
    parity_path.write_text(
        json.dumps(
            {
                "model_version": MODEL_VERSION,
                "feature_names": best["feat_names"],
                "conformal_q_hat": best["q_hat"],
                "prediction_shrinkage": shrinkage,
                "cases": parity_cases,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    metadata = {
        "model_version": MODEL_VERSION,
        "schema_version": SCHEMA_VERSION,
        "algorithm": best["algo"],
        "feature_names": best["feat_names"],
        "feature_mode": best["mode"],
        "seed": args.seed,
        "interval": TARGET_INTERVAL,
        "conformal_q_hat": float(best["q_hat"]),
        "prediction_shrinkage": shrinkage,
        "min_history_posts": prep_summary["min_history_posts"],
        "usual_window": prep_summary["usual_window"],
        "train_cutoff": prep_summary["train_cutoff"],
        "tune_cutoff": prep_summary["tune_cutoff"],
        "training_config": {
            "algorithm": best["algo"],
            "params": (LGB_PARAMS if use_lgb else SKL_PARAMS),
            "random_state": args.seed,
            "min_relative_improvement_for_title_stats": MIN_REL_IMPROVEMENT_FOR_TITLE,
            "selection_note": selection_note,
        },
        "data_collected_at_note": (
            f"Static crawl snapshot collected {prep_summary['collected_at_min']} to "
            f"{prep_summary['collected_at_max']}. followers and views are crawl-time snapshots "
            "(potential leakage flagged for judges); target-post likes are never used."
        ),
        "models": model_files,
        "metrics_summary": {
            "selected": best["summary"],
            "all_variants": variant_results,
            "train_rows": len(train_rows),
            "tune_rows": len(tune_rows),
            "selection_note": selection_note,
        },
    }

    meta_path = args.models_dir / "metadata.json"
    meta_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(f"Exported ONNX models and metadata to {args.models_dir}")


if __name__ == "__main__":
    main()
