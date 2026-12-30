import { z } from "zod";

/**
 * Shared Zod contracts for Agent 2: Influencer Intel
 * Matches the Spend It Right 2027 Technical Approach specification.
 */

export const PastPostSchema = z.object({
  post_date: z.string().min(1, "post_date is required (ISO-8601 date or timestamp)"),
  title: z.string().default(""),
  views: z.number().finite().nonnegative(),
  duration_s: z.number().finite().nonnegative().optional(),
  is_short: z.union([z.boolean(), z.literal(0), z.literal(1)]).optional(),
});

export const PlannedPostSchema = z.object({
  topic: z.string().optional(),
  title: z.string().optional(),
  post_date: z.string().optional(),
  duration_s: z.number().finite().nonnegative().optional(),
  is_short: z.union([z.boolean(), z.literal(0), z.literal(1)]).optional(),
});

export const IntelInputSchema = z.object({
  as_of_date: z.string().min(1, "as_of_date is required (ISO-8601 date or timestamp)"),
  creator_id: z.string().min(1, "creator_id is required (anonymized ID preferred)"),
  followers: z.number().finite().nonnegative(),
  past_posts: z.array(PastPostSchema),
  planned_post: PlannedPostSchema.optional(),
  unseen_creator: z.boolean().optional(),
});

export const LogRatioSchema = z.object({
  q10: z.number().finite(),
  q50: z.number().finite(),
  q90: z.number().finite(),
});

export const PredictedViewsSchema = z.object({
  low: z.number().finite().nonnegative(),
  median: z.number().finite().nonnegative(),
  high: z.number().finite().nonnegative(),
});

export const IntelOutputSchema = z.object({
  agent: z.literal("influencer_intel"),
  schema_version: z.literal("1.0"),
  model_version: z.string().min(1),
  creator_id: z.string().min(1),
  as_of_date: z.string().min(1),
  target_post_date: z.string().min(1),
  usual_views: z.number().finite().nonnegative(),
  log_ratio: LogRatioSchema,
  predicted_views: PredictedViewsSchema,
  interval: z.number().gt(0).lt(1),
  unseen_creator: z.boolean(),
  history_posts: z.number().int().nonnegative(),
  confidence_note: z.string().optional(),
  warnings: z.array(z.string()).default([]),
});

export const ModelMetadataSchema = z.object({
  model_version: z.string(),
  schema_version: z.literal("1.0"),
  algorithm: z.string(),
  feature_names: z.array(z.string()),
  feature_mode: z.enum(["no_content", "with_title_stats", "with_embeddings"]),
  seed: z.number().int(),
  interval: z.number().gt(0).lt(1),
  conformal_q_hat: z.number().finite(),
  prediction_shrinkage: z.number().gt(0).lte(1).default(1),
  min_history_posts: z.number().int().min(1),
  usual_window: z.number().int().min(1),
  train_cutoff: z.string(),
  tune_cutoff: z.string(),
  data_collected_at_note: z.string(),
  models: z.object({
    q10: z.string(),
    q50: z.string(),
    q90: z.string(),
  }),
  training_config: z.record(z.unknown()).optional(),
  metrics_summary: z.record(z.unknown()).optional(),
});

export type PastPost = z.infer<typeof PastPostSchema>;
export type PlannedPost = z.infer<typeof PlannedPostSchema>;
export type IntelInput = z.infer<typeof IntelInputSchema>;
export type IntelOutput = z.infer<typeof IntelOutputSchema>;
export type ModelMetadata = z.infer<typeof ModelMetadataSchema>;
