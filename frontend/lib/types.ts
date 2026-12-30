export type Views = {
  low: number;
  median: number;
  high: number;
};

export type BriefInput = {
  brand: string;
  product: string;
  brief_text: string;
  topics: string[];
  avoid: string[];
  budget_inr: number;
};

export type Brief = BriefInput & { id: string };

export type Flag = {
  type: string;
  severity: string;
  detail: string;
  evidence_post_ids: string[];
};

export type Allocation = {
  creator_id: string;
  name: string;
  band: string;
  followers: number;
  posts: number;
  price_per_post_inr: number;
  cost_inr: number;
  views_per_post: Views;
  trust_score: number;
  fit_score: number;
  flags: Flag[];
};

export type Rejected = {
  creator_id: string;
  name: string;
  reason_code: 'BANNED_BY_MANAGER' | 'EXCLUDED_CONTENT' | 'LOW_TRUST' | 'LOW_FIT';
  predicted_median_views: number;
  trust_score: number;
  fit_score: number;
};

export type Topic = {
  rank: number;
  topic_id: string;
  label: string;
  keywords: string[];
  growth_log_ratio: number;
  recent_posts_8w: number;
};

export type Plan = {
  id: string;
  brief_id: string;
  schema_version: string;
  as_of_date: string;
  status: 'pending_approval' | 'approved' | 'rejected';
  decided_at?: string;
  email_sent?: boolean;
  options: { locked: string[]; banned: string[] };
  budget_inr: number;
  spent_inr: number;
  unspent_inr: number;
  disclaimer: string;
  top_topics: Topic[];
  allocations: Allocation[];
  rejected: Rejected[];
};

export type ChatResponse =
  | { type: 'plan' | 'confirm_approval'; reply: string }
  | { type: 'creator'; reply: string; creator: Allocation | Rejected }
  | { type: 'replan'; reply: string; plan: Plan; diff: { added: string[]; removed: string[] } };

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
};
