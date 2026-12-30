import fs from "node:fs";
import path from "node:path";
import * as ort from "onnxruntime-node";
import {
  IntelInputSchema,
  IntelOutputSchema,
  ModelMetadataSchema,
  type IntelInput,
  type IntelOutput,
  type ModelMetadata,
} from "../../../schemas/src/intel.js";
import { buildFeatureDict, invertLogRatio, toFeatureArray } from "./features.js";

/**
 * Agent 2: Influencer Intel
 *
 * Loads the trained & conformal-calibrated ONNX quantile models (`q10`, `q50`, `q90`)
 * once and exposes a plain, Zod-validated prediction function that teammates
 * (Planner / Campaign Auditor / Web UI) can call directly.
 */
interface SessionIo {
  inputName: string;
  outputName: string;
}

type ModelSessions = {
  q10: ort.InferenceSession;
  q50: ort.InferenceSession;
  q90: ort.InferenceSession;
};

export class InfluencerIntelAgent {
  private readonly metadata: ModelMetadata;
  private readonly sessions: ModelSessions;
  private readonly io: Record<keyof ModelSessions, SessionIo>;

  private constructor(metadata: ModelMetadata, sessions: ModelSessions) {
    this.metadata = metadata;
    this.sessions = sessions;
    this.io = {
      q10: { inputName: sessions.q10.inputNames[0], outputName: sessions.q10.outputNames[0] },
      q50: { inputName: sessions.q50.inputNames[0], outputName: sessions.q50.outputNames[0] },
      q90: { inputName: sessions.q90.inputNames[0], outputName: sessions.q90.outputNames[0] },
    };
  }

  static async load(modelsDir: string): Promise<InfluencerIntelAgent> {
    const metaPath = path.join(modelsDir, "metadata.json");
    const rawMeta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
    const metadata = ModelMetadataSchema.parse(rawMeta);

    const [q10, q50, q90] = await Promise.all([
      ort.InferenceSession.create(path.join(modelsDir, metadata.models.q10)),
      ort.InferenceSession.create(path.join(modelsDir, metadata.models.q50)),
      ort.InferenceSession.create(path.join(modelsDir, metadata.models.q90)),
    ]);

    return new InfluencerIntelAgent(metadata, { q10, q50, q90 });
  }

  getMetadata(): ModelMetadata {
    return this.metadata;
  }

  /**
   * Run raw ONNX inference directly on a pre-built feature array.
   * Useful for Python-vs-Node ONNX parity verification tests.
   */
  async predictRawFromVector(vec: Float32Array): Promise<{ q10: number; q50: number; q90: number }> {
    const n = this.metadata.feature_names.length;
    if (vec.length !== n) {
      throw new Error(`Feature vector length mismatch: expected ${n}, got ${vec.length}`);
    }
    for (let i = 0; i < vec.length; i++) {
      if (!Number.isFinite(vec[i])) {
        throw new Error(`Non-finite value in feature vector at index ${i}`);
      }
    }

    const tensor = new ort.Tensor("float32", vec, [1, vec.length]);

    const runOne = async (key: keyof ModelSessions): Promise<number> => {
      const { inputName, outputName } = this.io[key];
      const results = await this.sessions[key].run({ [inputName]: tensor });
      return Number(results[outputName].data[0]);
    };

    const [q10, q50, q90] = await Promise.all([runOne("q10"), runOne("q50"), runOne("q90")]);
    return { q10, q50, q90 };
  }

  /**
   * Predict a creator's next-post view count with a conformal-calibrated 80% range.
   */
  async predict(rawInput: IntelInput): Promise<IntelOutput> {
    const input = IntelInputSchema.parse(rawInput);
    const warnings: string[] = [];

    // planned_post.post_date is the date the post will be published; features are
    // computed strictly relative to that date (matching training). Echo the caller's
    // as_of_date separately in `as_of_date` and expose the feature date as `target_post_date`.
    const targetDate = input.planned_post?.post_date ?? input.as_of_date;
    const targetTitle = input.planned_post?.title ?? input.planned_post?.topic;

    const { features, usualViews, historyPosts, droppedFuturePosts } = buildFeatureDict({
      asOfDate: targetDate,
      followers: input.followers,
      pastPosts: input.past_posts,
      targetDurationS: input.planned_post?.duration_s,
      targetIsShort: input.planned_post?.is_short,
      targetTitle,
      usualWindow: this.metadata.usual_window,
    });

    if (droppedFuturePosts > 0) {
      warnings.push(
        `Excluded ${droppedFuturePosts} post(s) dated on or after ${targetDate} to prevent leakage.`,
      );
    }

    if (historyPosts < this.metadata.min_history_posts) {
      throw new Error(
        `Insufficient history: only ${historyPosts} eligible past post(s) before ${targetDate}; ` +
          `minimum required is ${this.metadata.min_history_posts}.`,
      );
    }
    if (historyPosts < this.metadata.usual_window) {
      warnings.push(
        `Creator has fewer than ${this.metadata.usual_window} earlier posts (${historyPosts}); median baseline is noisier.`,
      );
    }

    const vec = toFeatureArray(features, this.metadata.feature_names);
    const raw = await this.predictRawFromVector(vec);

    // Apply post-hoc shrinkage toward the usual-views baseline (y = 0),
    // then conformalised quantile regression (CQR) adjustment and monotonicity.
    const shrinkage = this.metadata.prediction_shrinkage ?? 1.0;
    const qHat = this.metadata.conformal_q_hat;
    const shrunkQ10 = raw.q10 * shrinkage;
    const shrunkQ50 = raw.q50 * shrinkage;
    const shrunkQ90 = raw.q90 * shrinkage;
    const rawLo = Math.min(shrunkQ10, shrunkQ50);
    const rawHi = Math.max(shrunkQ90, shrunkQ50);
    const q10 = Math.min(rawLo - qHat, shrunkQ50);
    const q50 = shrunkQ50;
    const q90 = Math.max(rawHi + qHat, shrunkQ50);

    const low = Math.round(invertLogRatio(q10, usualViews));
    const median = Math.round(invertLogRatio(q50, usualViews));
    const high = Math.round(invertLogRatio(q90, usualViews));

    const output: IntelOutput = {
      agent: "influencer_intel",
      schema_version: "1.0",
      model_version: this.metadata.model_version,
      creator_id: input.creator_id,
      as_of_date: input.as_of_date,
      target_post_date: targetDate,
      usual_views: Math.round(usualViews),
      log_ratio: {
        q10: Number(q10.toFixed(4)),
        q50: Number(q50.toFixed(4)),
        q90: Number(q90.toFixed(4)),
      },
      predicted_views: {
        low,
        median,
        high,
      },
      interval: this.metadata.interval,
      unseen_creator: Boolean(input.unseen_creator ?? false),
      history_posts: historyPosts,
      confidence_note:
        "Calibrated 80% interval via split conformalised quantile regression (CQR) on tuning data, " +
        "with shrinkage toward the creator's usual-views baseline. " +
        "Note: training followers/views are crawl-time snapshots.",
      warnings,
    };

    return IntelOutputSchema.parse(output);
  }
}
