import type { PastPost } from "../../../schemas/src/intel.js";

/**
 * Strictly past-only feature engineering for Agent 2: Influencer Intel.
 * Mirrors `training/features.py` 1-to-1 so Python training and Node.js ONNX
 * inference stay in exact numeric parity.
 *
 * NO-LEAKAGE GUARANTEE:
 * Any post in `past_posts` with `post_date >= as_of_date` is strictly ignored.
 */

export const USUAL_WINDOW = 10;

export const BASE_FEATURE_NAMES = [
  "log_usual_views",
  "log_followers",
  "log_usual_per_follower",
  "history_posts_log1p",
  "ratio_last_1",
  "ratio_last_3_mean",
  "ratio_last_5_mean",
  "ratio_last_10_std",
  "ratio_last_10_mad",
  "ratio_trend_3_vs_10",
  "short_share_last_10",
  "median_duration_log1p_last_10",
  "days_since_last_post_log1p",
  "posts_per_30d",
  "target_is_short",
  "target_duration_log1p",
  "target_weekday",
  "target_hour",
  "target_is_weekend",
  // Derived interaction/scale features (all strictly past-only + planned target attributes)
  "ratio_last_1_abs",
  "ratio_3_vs_1",
  "duration_ratio_log",
  "short_shift",
  "posts_per_30d_per_hist",
] as const;

export const TITLE_STAT_FEATURE_NAMES = [
  "title_len_chars",
  "title_len_words",
  "title_has_question",
  "title_has_exclaim",
  "title_has_number",
  "title_hashtag_count",
] as const;

// Scale-normalized same-format history + lagged dynamics features.
// Computed only from strictly earlier posts and normalized by the creator's own
// usual-views baseline so they transfer to unseen creators.
export const HISTORY_DYNAMIC_FEATURE_NAMES = [
  "ratio_last_20_mean",
  "usual_vs_history_mean",
  "short_median_vs_usual_log",
  "same_format_mean_vs_usual_log",
  "same_format_median_vs_usual_log",
  "same_format_median_smoothed_vs_usual_log",
  "same_format_median_last5_vs_usual_log",
  "same_format_median_last20_vs_usual_log",
  "same_format_last_vs_usual_log",
  "same_format_y_mean_5",
  "same_format_y_median_all",
  "y_lag_2",
  "y_trend_3_vs_10",
] as const;

// Additional strictly past-only, scale-normalized format-history, dynamics,
// and posting-cadence features (all title-free and free of creator-absolute scale).
export const EXTRA_DYNAMIC_FEATURE_NAMES = [
  "ratio_last_30_mean",
  "ratio_last_10_min",
  "views_slope_10",
  "gap_ratio_last_vs_med",
  "posts_last_365d",
  "short_count_log1p",
  "hist_range_log",
  "format_median_diff_log",
  "same_format_logmean_vs_usual_log",
  "same_format_logmean_last10_vs_usual_log",
  "same_format_median_last10_vs_usual_log",
  "target_dur_vs_same_format_log",
  "same_format_y_mean_all",
  "same_format_y_lag_1",
  "other_format_y_mean_5",
] as const;

// Curated title-free feature subset selected on training-only temporal CV / group
// (creator) CV validation (no absolute creator-scale fields).
export const MODEL_FEATURE_NAMES = [
  "same_format_median_last20_vs_usual_log",
  "same_format_median_last5_vs_usual_log",
  "same_format_logmean_last10_vs_usual_log",
  "same_format_median_smoothed_vs_usual_log",
  "same_format_logmean_vs_usual_log",
  "same_format_median_vs_usual_log",
  "target_dur_vs_same_format_log",
  "same_format_mean_vs_usual_log",
  "ratio_last_5_mean",
  "same_format_median_last10_vs_usual_log",
  "views_slope_10",
  "duration_ratio_log",
  "same_format_y_median_all",
  "same_format_y_mean_5",
  "same_format_last_vs_usual_log",
  "same_format_y_mean_all",
  "gap_ratio_last_vs_med",
  "other_format_y_mean_5",
  "short_count_log1p",
  "ratio_last_30_mean",
  "hist_range_log",
  "ratio_last_10_min",
  "ratio_last_3_mean",
  "format_median_diff_log",
  "same_format_y_lag_1",
  "posts_last_365d",
] as const;

export function parseIsoDate(value: string): Date {
  let text = value.trim();
  // Support both "YYYY-MM-DD HH:mm:ss" and "YYYY-MM-DDTHH:mm:ss" forms.
  text = text.replace(/^(\d{4}-\d{2}-\d{2})\s+/, "$1T");
  // Normalize timezone offsets like +0000 to +00:00.
  text = text.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");

  // Match Python: treat timezone-naive values as UTC.
  const hasTz = /[zZ]$|[+-]\d{2}:\d{2}$/.test(text);
  let normalized: string;
  if (hasTz) {
    normalized = text;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    normalized = `${text}T00:00:00Z`;
  } else {
    normalized = `${text}Z`;
  }

  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid ISO-8601 date string: "${value}"`);
  }
  return d;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return 0.5 * (sorted[mid - 1] + sorted[mid]);
}

export function computeUsualViews(pastViews: number[], window = USUAL_WINDOW): number {
  if (pastViews.length === 0) return 0;
  const recent = pastViews.slice(-window);
  return Math.max(0, median(recent));
}

function meanOrZero(values: number[]): number {
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

function slopeOrZero(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mx = (n - 1) / 2;
  const my = meanOrZero(values);
  let den = 0;
  for (let x = 0; x < n; x++) den += (x - mx) * (x - mx);
  if (den === 0) return 0;
  let num = 0;
  for (let x = 0; x < n; x++) num += (x - mx) * (values[x] - my);
  return num / den;
}

interface EligiblePost {
  ms: number;
  views: number;
  durationS: number;
  isShort: number;
}

function computeDynamicYHistory(eligible: EligiblePost[], window: number): Array<number | null> {
  const out: Array<number | null> = new Array(eligible.length).fill(null);
  const priorViews: number[] = [];
  let i = 0;
  while (i < eligible.length) {
    let j = i + 1;
    while (j < eligible.length && eligible[j].ms === eligible[i].ms) j++;
    if (priorViews.length > 0) {
      const priorUsual = computeUsualViews(priorViews, window);
      for (let k = i; k < j; k++) {
        out[k] = computeLogRatio(eligible[k].views, priorUsual);
      }
    }
    for (let k = i; k < j; k++) priorViews.push(eligible[k].views);
    i = j;
  }
  return out;
}

export function computeLogRatio(views: number, usualViews: number): number {
  return Math.log((Math.max(0, views) + 1) / (Math.max(0, usualViews) + 1));
}

export function invertLogRatio(logRatio: number, usualViews: number): number {
  const y = Math.max(-20, Math.min(20, logRatio));
  return Math.max(0, (Math.max(0, usualViews) + 1) * Math.exp(y) - 1);
}

export function extractTitleStats(title?: string): Record<string, number> {
  const t = (title ?? "").trim();
  const words = t.split(/\s+/).filter(Boolean);
  let hashtagCount = 0;
  let hasNumber = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === "#") hashtagCount++;
    if (ch >= "0" && ch <= "9") hasNumber = true;
  }
  // Count Unicode code points (not UTF-16 code units) to match Python `len(t)`.
  const charCount = Array.from(t).length;
  return {
    title_len_chars: charCount,
    title_len_words: words.length,
    title_has_question: t.includes("?") ? 1 : 0,
    title_has_exclaim: t.includes("!") ? 1 : 0,
    title_has_number: hasNumber ? 1 : 0,
    title_hashtag_count: hashtagCount,
  };
}

function toShortFlag(val: boolean | 0 | 1 | undefined): number {
  if (val === true || val === 1) return 1;
  return 0;
}

export interface BuildFeaturesParams {
  asOfDate: string;
  followers: number;
  pastPosts: PastPost[];
  targetDurationS?: number;
  targetIsShort?: boolean | 0 | 1;
  targetTitle?: string;
  usualWindow?: number;
}

export interface BuildFeaturesResult {
  features: Record<string, number>;
  usualViews: number;
  historyPosts: number;
  droppedFuturePosts: number;
}

export function buildFeatureDict(params: BuildFeaturesParams): BuildFeaturesResult {
  const asOfDt = parseIsoDate(params.asOfDate);
  const asOfMs = asOfDt.getTime();
  const usualWindow = params.usualWindow ?? USUAL_WINDOW;

  // STRICT NO-LEAKAGE GUARD: keep only posts strictly earlier than as_of_date
  const eligible: EligiblePost[] = [];
  let droppedFuturePosts = 0;

  for (const p of params.pastPosts) {
    const pMs = parseIsoDate(p.post_date).getTime();
    if (pMs >= asOfMs) {
      droppedFuturePosts++;
      continue;
    }
    eligible.push({
      ms: pMs,
      views: Math.max(0, p.views),
      durationS: Math.max(0, p.duration_s ?? 0),
      isShort: toShortFlag(p.is_short),
    });
  }

  eligible.sort((a, b) => a.ms - b.ms);
  const historyPosts = eligible.length;
  const usualViews = computeUsualViews(
    eligible.map((x) => x.views),
    usualWindow,
  );

  const recent = eligible.slice(-usualWindow);
  const recentRatios = recent.map((x) => computeLogRatio(x.views, usualViews));

  let ratioLast1 = 0;
  let ratioLast3Mean = 0;
  let ratioLast5Mean = 0;
  let ratioLast10Std = 0;
  let ratioLast10Mad = 0;
  let ratioTrend3Vs10 = 0;

  if (recentRatios.length > 0) {
    ratioLast1 = recentRatios[recentRatios.length - 1];
    const last3 = recentRatios.slice(-3);
    ratioLast3Mean = last3.reduce((a, b) => a + b, 0) / last3.length;
    const last5 = recentRatios.slice(-5);
    ratioLast5Mean = last5.reduce((a, b) => a + b, 0) / last5.length;
    const meanR = recentRatios.reduce((a, b) => a + b, 0) / recentRatios.length;
    const varR = recentRatios.reduce((a, b) => a + (b - meanR) ** 2, 0) / recentRatios.length;
    ratioLast10Std = Math.sqrt(varR);
    const medR = median(recentRatios);
    ratioLast10Mad = median(recentRatios.map((r) => Math.abs(r - medR)));
    ratioTrend3Vs10 = ratioLast3Mean - meanR;
  }

  let shortShareLast10 = 0;
  let medianDurationS = 0;
  let daysSinceLast = 30;

  if (recent.length > 0) {
    shortShareLast10 = recent.reduce((a, b) => a + b.isShort, 0) / recent.length;
    medianDurationS = median(recent.map((x) => x.durationS));
    daysSinceLast = Math.max(0, (asOfMs - recent[recent.length - 1].ms) / 86_400_000);
  }

  const windowStartMs = asOfMs - 30 * 86_400_000;
  let postsIn30d = 0;
  for (const x of eligible) {
    if (x.ms >= windowStartMs) postsIn30d++;
  }

  const safeFollowers = Math.max(0, params.followers);
  const logUsualViews = Math.log1p(usualViews);
  const logFollowers = Math.log1p(safeFollowers);
  const logUsualPerFollower = Math.log((usualViews + 1) / (safeFollowers + 1));

  const tShort =
    params.targetIsShort === undefined
      ? shortShareLast10 >= 0.5
        ? 1
        : 0
      : toShortFlag(params.targetIsShort);
  const tDur =
    params.targetDurationS === undefined ? medianDurationS : Math.max(0, params.targetDurationS);
  const log1pMedianDuration = Math.log1p(medianDurationS);
  const log1pTargetDuration = Math.log1p(tDur);

  // Match Python datetime.weekday(): Monday=0 .. Sunday=6
  const jsDay = asOfDt.getUTCDay(); // Sunday=0 .. Saturday=6
  const weekday = (jsDay + 6) % 7;
  const hour = asOfDt.getUTCHours();
  const isWeekend = weekday >= 5 ? 1 : 0;

  // --- Scale-normalized same-format history + lagged dynamics (strictly past-only) ---
  const viewsAll = eligible.map((x) => x.views);
  const isShortAll = eligible.map((x) => x.isShort);
  const dursAll = eligible.map((x) => x.durationS);
  const sameFormatViews: number[] = [];
  const sameFormatDurs: number[] = [];
  const shortViews: number[] = [];
  const longViews: number[] = [];
  for (let k = 0; k < eligible.length; k++) {
    if (isShortAll[k] === tShort) {
      sameFormatViews.push(viewsAll[k]);
      sameFormatDurs.push(dursAll[k]);
    }
    if (isShortAll[k] === 1) shortViews.push(viewsAll[k]);
    if (isShortAll[k] === 0) longViews.push(viewsAll[k]);
  }

  const ratioLast20Mean =
    viewsAll.length > 0 ? meanOrZero(viewsAll.slice(-20).map((v) => computeLogRatio(v, usualViews))) : 0;
  const ratioLast30Mean =
    viewsAll.length > 0 ? meanOrZero(viewsAll.slice(-30).map((v) => computeLogRatio(v, usualViews))) : 0;
  const usualVsHistoryMean =
    viewsAll.length > 0 ? logUsualViews - meanOrZero(viewsAll.map((v) => Math.log1p(v))) : 0;

  const recent10Views = viewsAll.slice(-10);
  const recent10Ratios = recent10Views.map((v) => computeLogRatio(v, usualViews));
  const ratioLast10Min = recent10Ratios.length > 0 ? Math.min(...recent10Ratios) : 0;
  const logViewsAll = viewsAll.map((v) => Math.log1p(v));
  const histRangeLog = logViewsAll.length > 0 ? Math.max(...logViewsAll) - Math.min(...logViewsAll) : 0;
  const viewsSlope10 =
    recent10Views.length >= 3 ? slopeOrZero(recent10Views.map((v) => Math.log1p(v))) : 0;

  let gapRatioLastVsMed = 0;
  if (eligible.length >= 2) {
    const gaps: number[] = [];
    for (let k = 1; k < eligible.length; k++) {
      gaps.push((eligible[k].ms - eligible[k - 1].ms) / 86_400_000);
    }
    const medGap = median(gaps.slice(-9));
    gapRatioLastVsMed = Math.log1p(daysSinceLast) - Math.log1p(medGap);
  }
  const windowStart365Ms = asOfMs - 365 * 86_400_000;
  let postsLast365d = 0;
  for (const x of eligible) {
    if (x.ms >= windowStart365Ms) postsLast365d++;
  }

  let sameFormatMeanVsUsual = 0;
  let sameFormatMedianVsUsual = 0;
  let sameFormatMedianSmoothedVsUsual = 0;
  let sameFormatMedianLast5VsUsual = 0;
  let sameFormatMedianLast10VsUsual = 0;
  let sameFormatMedianLast20VsUsual = 0;
  let sameFormatLastVsUsual = 0;
  let sameFormatLogMeanVsUsual = 0;
  let sameFormatLogMeanLast10VsUsual = 0;
  let targetDurVsSameFormatLog = 0;
  if (sameFormatViews.length > 0) {
    const sameMedian = median(sameFormatViews);
    const sameCount = sameFormatViews.length;
    sameFormatMeanVsUsual = Math.log((meanOrZero(sameFormatViews) + 1) / (usualViews + 1));
    sameFormatMedianVsUsual = computeLogRatio(sameMedian, usualViews);
    sameFormatMedianSmoothedVsUsual = Math.log(
      (((sameMedian * sameCount + 2 * usualViews) / (sameCount + 2) + 1) / (usualViews + 1)),
    );
    sameFormatMedianLast5VsUsual = computeLogRatio(median(sameFormatViews.slice(-5)), usualViews);
    sameFormatMedianLast10VsUsual = computeLogRatio(median(sameFormatViews.slice(-10)), usualViews);
    sameFormatMedianLast20VsUsual = computeLogRatio(median(sameFormatViews.slice(-20)), usualViews);
    sameFormatLastVsUsual = computeLogRatio(sameFormatViews[sameFormatViews.length - 1], usualViews);
    sameFormatLogMeanVsUsual = meanOrZero(sameFormatViews.map((v) => computeLogRatio(v, usualViews)));
    sameFormatLogMeanLast10VsUsual = meanOrZero(
      sameFormatViews.slice(-10).map((v) => computeLogRatio(v, usualViews)),
    );
    targetDurVsSameFormatLog = log1pTargetDuration - Math.log1p(median(sameFormatDurs));
  }
  const shortMedianVsUsual =
    shortViews.length > 0 ? computeLogRatio(median(shortViews), usualViews) : 0;
  const shortCountLog1p = Math.log1p(shortViews.length);
  const formatMedianDiffLog =
    shortViews.length > 0 && longViews.length > 0
      ? (shortViews.length > 0 ? computeLogRatio(median(shortViews), usualViews) : 0) -
        (longViews.length > 0 ? computeLogRatio(median(longViews), usualViews) : 0)
      : 0;

  const dynYAll = computeDynamicYHistory(eligible, usualWindow);
  const pastDynY: number[] = [];
  const sameFormatDynY: number[] = [];
  const otherFormatDynY: number[] = [];
  for (let k = 0; k < eligible.length; k++) {
    const v = dynYAll[k];
    if (v !== null) {
      pastDynY.push(v);
      if (isShortAll[k] === tShort) sameFormatDynY.push(v);
      else otherFormatDynY.push(v);
    }
  }
  const sameFormatYMean5 = meanOrZero(sameFormatDynY.slice(-5));
  const sameFormatYMedianAll = median(sameFormatDynY);
  const sameFormatYMeanAll = meanOrZero(sameFormatDynY);
  const sameFormatYLag1 =
    sameFormatDynY.length > 0 ? sameFormatDynY[sameFormatDynY.length - 1] : 0;
  const otherFormatYMean5 = meanOrZero(otherFormatDynY.slice(-5));
  const yLag2 = pastDynY.length >= 2 ? pastDynY[pastDynY.length - 2] : 0;
  const yTrend3Vs10 = meanOrZero(pastDynY.slice(-3)) - meanOrZero(pastDynY.slice(-10));

  const features: Record<string, number> = {
    log_usual_views: logUsualViews,
    log_followers: logFollowers,
    log_usual_per_follower: logUsualPerFollower,
    history_posts_log1p: Math.log1p(historyPosts),
    ratio_last_1: ratioLast1,
    ratio_last_3_mean: ratioLast3Mean,
    ratio_last_5_mean: ratioLast5Mean,
    ratio_last_10_std: ratioLast10Std,
    ratio_last_10_mad: ratioLast10Mad,
    ratio_trend_3_vs_10: ratioTrend3Vs10,
    short_share_last_10: shortShareLast10,
    median_duration_log1p_last_10: log1pMedianDuration,
    days_since_last_post_log1p: Math.log1p(daysSinceLast),
    posts_per_30d: postsIn30d,
    target_is_short: tShort,
    target_duration_log1p: log1pTargetDuration,
    target_weekday: weekday,
    target_hour: hour,
    target_is_weekend: isWeekend,
    ratio_last_1_abs: Math.abs(ratioLast1),
    ratio_3_vs_1: ratioLast3Mean - ratioLast1,
    duration_ratio_log: log1pTargetDuration - log1pMedianDuration,
    short_shift: tShort - shortShareLast10,
    posts_per_30d_per_hist: postsIn30d / (historyPosts + 1.0),
    // Scale-normalized same-format history + lagged dynamics
    ratio_last_20_mean: ratioLast20Mean,
    usual_vs_history_mean: usualVsHistoryMean,
    short_median_vs_usual_log: shortMedianVsUsual,
    same_format_mean_vs_usual_log: sameFormatMeanVsUsual,
    same_format_median_vs_usual_log: sameFormatMedianVsUsual,
    same_format_median_smoothed_vs_usual_log: sameFormatMedianSmoothedVsUsual,
    same_format_median_last5_vs_usual_log: sameFormatMedianLast5VsUsual,
    same_format_median_last20_vs_usual_log: sameFormatMedianLast20VsUsual,
    same_format_last_vs_usual_log: sameFormatLastVsUsual,
    same_format_y_mean_5: sameFormatYMean5,
    same_format_y_median_all: sameFormatYMedianAll,
    y_lag_2: yLag2,
    y_trend_3_vs_10: yTrend3Vs10,
    // Additional scale-normalized format-history, dynamics, and cadence features
    ratio_last_30_mean: ratioLast30Mean,
    ratio_last_10_min: ratioLast10Min,
    views_slope_10: viewsSlope10,
    gap_ratio_last_vs_med: gapRatioLastVsMed,
    posts_last_365d: postsLast365d,
    short_count_log1p: shortCountLog1p,
    hist_range_log: histRangeLog,
    format_median_diff_log: formatMedianDiffLog,
    same_format_logmean_vs_usual_log: sameFormatLogMeanVsUsual,
    same_format_logmean_last10_vs_usual_log: sameFormatLogMeanLast10VsUsual,
    same_format_median_last10_vs_usual_log: sameFormatMedianLast10VsUsual,
    target_dur_vs_same_format_log: targetDurVsSameFormatLog,
    same_format_y_mean_all: sameFormatYMeanAll,
    same_format_y_lag_1: sameFormatYLag1,
    other_format_y_mean_5: otherFormatYMean5,
    ...extractTitleStats(params.targetTitle),
  };

  return {
    features,
    usualViews,
    historyPosts,
    droppedFuturePosts,
  };
}

export function toFeatureArray(features: Record<string, number>, featureNames: string[]): Float32Array {
  const arr = new Float32Array(featureNames.length);
  for (let i = 0; i < featureNames.length; i++) {
    const name = featureNames[i];
    const value = features[name];
    if (value === undefined || !Number.isFinite(value)) {
      throw new Error(`Missing or non-finite feature "${name}"`);
    }
    arr[i] = value;
  }
  return arr;
}
