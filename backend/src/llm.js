export function isLlmConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.ANTHROPIC_API_KEY?.trim());
}

async function callLlm(systemPrompt, userPrompt, maxTokens = 400) {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash';
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            maxOutputTokens: Math.min(maxTokens, 240),
            temperature: 0.2,
          },
        }),
      }
    );
    if (res.ok) {
      const data = await res.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }
    console.error('Gemini API error:', res.status, await res.text().catch(() => ''));
    return '';
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    const model = process.env.LLM_MODEL || 'claude-3-5-sonnet-20241022';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': anthropicKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return data.content?.[0]?.text || '';
    }
  }
  return '';
}

/**
 * Fill missing topics/avoid from brief_text using Anthropic or regex fallback.
 */
export async function enrichBrief(brief) {
  const topics = Array.isArray(brief.topics) ? [...brief.topics] : [];
  const avoid = Array.isArray(brief.avoid) ? [...brief.avoid] : [];

  if (topics.length > 0 && avoid.length > 0) {
    return { ...brief, topics, avoid };
  }

  if (isLlmConfigured()) {
    try {
      const text = await callLlm(
        'Extract campaign topics and exclusions. Return ONLY valid JSON: { "topics": string[], "avoid": string[] }.',
        `Brand: ${brief.brand}\nProduct: ${brief.product}\nBrief: ${brief.brief_text}`,
        256
      );
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (topics.length === 0 && Array.isArray(parsed.topics)) {
          topics.push(...parsed.topics.map(String).slice(0, 5));
        }
        if (avoid.length === 0 && Array.isArray(parsed.avoid)) {
          avoid.push(...parsed.avoid.map(String).slice(0, 5));
        }
        return { ...brief, topics, avoid };
      }
    } catch {
      // fall back to regex
    }
  }

  // Regex / keyword fallback
  if (topics.length === 0) {
    const knownTopics = ['skincare', 'beauty', 'sunscreen', 'tech', 'fitness', 'food', 'fashion', 'finance', 'lifestyle', 'grooming'];
    const lower = `${brief.product} ${brief.brief_text}`.toLowerCase();
    for (const t of knownTopics) {
      if (lower.includes(t)) topics.push(t);
    }
    if (topics.length === 0) topics.push('lifestyle');
  }

  return { ...brief, topics, avoid };
}

/**
 * Parse chat intent into { type: 'plan'|'creator'|'replan'|'confirm_approval', ... }.
 */
export async function parseChatIntent(message, plan) {
  const allCreators = [...(plan.allocations || []), ...(plan.rejected || [])];

  if (isLlmConfigured()) {
    try {
      const model = process.env.LLM_MODEL || 'claude-3-5-sonnet-20241022';
      const summaryPlan = {
        budget_inr: plan.budget_inr,
        spent_inr: plan.spent_inr,
        unspent_inr: plan.unspent_inr,
        status: plan.status,
        allocations: (plan.allocations || []).map((a) => ({
          creator_id: a.creator_id,
          name: a.name,
          band: a.band,
          posts: a.posts,
          cost_inr: a.cost_inr,
          views_per_post: a.views_per_post,
          fit_score: a.fit_score,
          trust_score: a.trust_score,
          flags: a.flags,
        })),
        rejected: (plan.rejected || []).slice(0, 10).map((r) => ({
          creator_id: r.creator_id,
          name: r.name,
          reason_code: r.reason_code,
          fit_score: r.fit_score,
          trust_score: r.trust_score,
        })),
        top_topics: (plan.top_topics || []).slice(0, 5).map((t) => t.label),
      };

      const text = await callLlm(
        'You are a concise, helpful influencer campaign analyst. Only cite numbers present in the provided plan JSON. Never invent numbers. Return ONLY valid JSON: {"type":"plan"|"creator"|"replan"|"confirm_approval","reply":string,"creator_id"?:string,"newBudgetInr"?:number}.',
        `Plan:\n${JSON.stringify(summaryPlan)}\n\nUser message: ${message}`,
        400
      );

      if (text) {
        const match = text.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (parsed.type === 'replan' && Number.isFinite(parsed.newBudgetInr) && parsed.newBudgetInr > 0) {
            return {
              type: 'replan',
              newBudgetInr: Math.round(parsed.newBudgetInr),
              reply: String(parsed.reply || ''),
            };
          }
          if (parsed.type === 'creator' && parsed.creator_id) {
            const creator = allCreators.find((c) => c.creator_id === parsed.creator_id);
            if (creator) {
              return {
                type: 'creator',
                creator,
                reply: String(parsed.reply || ''),
              };
            }
          }
          if (parsed.type === 'confirm_approval') {
            return {
              type: 'confirm_approval',
              reply: String(parsed.reply || 'Ready to approve this plan.'),
            };
          }
          if (parsed.reply) {
            return {
              type: 'plan',
              reply: String(parsed.reply),
            };
          }
        }
      }
    } catch {
      // fall back to regex
    }
  }

  const lower = message.toLowerCase();

  // Check for approval intent
  if (/\bapprove\b|\bconfirm\b|\bsign off\b/.test(lower)) {
    return {
      type: 'confirm_approval',
      reply: 'Ready to approve this plan. Please confirm in the approval dialog.',
    };
  }

  // Check for budget replan in lakh (e.g. "6 lakh", "10 lakhs", "8.5 lakh")
  const lakhMatch = lower.match(/(\d+(?:\.\d+)?)\s*lakhs?/i);
  if (lakhMatch) {
    const newBudgetInr = Math.round( parseFloat(lakhMatch[1]) * 100000 );
    return {
      type: 'replan',
      newBudgetInr,
      reply: `Re-planning with a budget of ₹${newBudgetInr.toLocaleString('en-IN')}.`,
    };
  }

  // Check for creator name mention
  for (const c of allCreators) {
    if (c.name && lower.includes(c.name.toLowerCase())) {
      const isAllocated = 'posts' in c;
      const reply = isAllocated
        ? `${c.name} is allocated ${c.posts} post(s) at ₹${c.cost_inr.toLocaleString('en-IN')} with ${c.views_per_post.median.toLocaleString('en-IN')} predicted median views per post.`
        : `${c.name} was rejected (${c.reason_code}) with trust ${c.trust_score} and fit ${c.fit_score}.`;
      return {
        type: 'creator',
        creator: c,
        reply,
      };
    }
  }

  // Default: explain current plan
  const totalCreators = plan.allocations?.length || 0;
  return {
    type: 'plan',
    reply: `This plan allocates ₹${plan.spent_inr.toLocaleString('en-IN')} of ₹${plan.budget_inr.toLocaleString('en-IN')} across ${totalCreators} creator(s), leaving ₹${plan.unspent_inr.toLocaleString('en-IN')} unspent.`,
  };
}
