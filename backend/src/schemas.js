import { z } from 'zod';

export const BriefInputSchema = z.object({
  brand: z.string().trim().min(1, 'Brand is required'),
  product: z.string().trim().min(1, 'Product is required'),
  brief_text: z.string().trim().min(1, 'Brief description is required'),
  topics: z.array(z.string().trim().min(1)).default([]),
  avoid: z.array(z.string().trim().min(1)).default([]),
  budget_inr: z.number().int().positive('Budget must be a positive integer'),
});

export const PlanRequestSchema = z.object({
  brief_id: z.string().trim().min(1, 'brief_id is required'),
  locked: z.array(z.string()).default([]),
  banned: z.array(z.string()).default([]),
});

export const ChatRequestSchema = z.object({
  plan_id: z.string().trim().min(1, 'plan_id is required'),
  message: z.string().trim().min(1, 'message is required'),
});

export const ApproveRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
});

export const TrendOutputSchema = z.object({
  model_version: z.string(),
  top_topics: z.array(
    z.object({
      rank: z.number().int().positive(),
      topic_id: z.string(),
      label: z.string(),
      keywords: z.array(z.string()),
      growth_log_ratio: z.number(),
      recent_posts_8w: z.number().int().nonnegative(),
    })
  ),
});

export const IntelOutputSchema = z.object({
  model_version: z.string(),
  creator_id: z.string(),
  usual_views: z.number().nonnegative(),
  predicted_views: z.object({
    low: z.number().nonnegative(),
    median: z.number().nonnegative(),
    high: z.number().nonnegative(),
  }),
  history_posts: z.number().int().nonnegative(),
});

export const AuditorOutputSchema = z.object({
  model_version: z.string(),
  creator_id: z.string(),
  trust_score: z.number().min(0).max(1),
  fit_score: z.number().min(0).max(1),
  flags: z.array(
    z.object({
      type: z.string(),
      severity: z.string(),
      detail: z.string(),
      evidence_post_ids: z.array(z.string()),
    })
  ),
  excluded_content_found: z.array(z.string()),
});
