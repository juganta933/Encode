import type { Brief, BriefInput, ChatResponse, Plan } from './types';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiError(0, 'Unable to reach the server. Please check your connection.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function createBrief(input: BriefInput): Promise<Brief> {
  return request<Brief>('/api/briefs', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function createPlan(
  briefId: string,
  options: { locked?: string[]; banned?: string[] } = {}
): Promise<Plan> {
  return request<Plan>('/api/plans', {
    method: 'POST',
    body: JSON.stringify({
      brief_id: briefId,
      locked: options.locked || [],
      banned: options.banned || [],
    }),
  });
}

export function getPlan(id: string): Promise<Plan> {
  return request<Plan>(`/api/plans/${encodeURIComponent(id)}`);
}

export function sendChat(planId: string, message: string): Promise<ChatResponse> {
  return request<ChatResponse>('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ plan_id: planId, message }),
  });
}

export function approvePlan(
  id: string,
  decision: 'approved' | 'rejected',
  email?: string
): Promise<Plan> {
  return request<Plan>(`/api/plans/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    body: JSON.stringify({ decision, ...(email ? { email } : {}) }),
  });
}
