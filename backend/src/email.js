import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.resolve(__dirname, '../public/logo-dark.png');

function getPublicLogoUrl() {
  if (process.env.PUBLIC_LOGO_URL?.trim()) {
    return process.env.PUBLIC_LOGO_URL.trim();
  }
  const origins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => s.startsWith('https://'));
  if (origins.length > 0) {
    return `${origins[0]}/logo-dark.png?v=2`;
  }
  return null;
}

export function isEmailConfigured() {
  return Boolean(process.env.EMAIL_API_URL?.trim() && process.env.EMAIL_API_KEY?.trim());
}

export async function sendApprovedPlanEmail({ to, plan }) {
  if (!to) return { sent: false, reason: 'No recipient email provided' };
  if (!isEmailConfigured()) {
    console.log(`[Email] Skipping send to ${to} (EMAIL_API_URL / EMAIL_API_KEY not configured)`);
    return { sent: false, reason: 'Email service not configured' };
  }

  const lines = [
    `Spend It Right — Approved Plan (${plan.id})`,
    `As of date: ${plan.as_of_date}`,
    `Total budget: ₹${plan.budget_inr.toLocaleString('en-IN')}`,
    `Total spent: ₹${plan.spent_inr.toLocaleString('en-IN')}`,
    `Unspent: ₹${plan.unspent_inr.toLocaleString('en-IN')}`,
    '',
    'Chosen Creators:',
    ...(plan.allocations || []).map(
      (a) =>
        `- ${a.name} (${a.band}): ${a.posts} post(s), ₹${a.cost_inr.toLocaleString('en-IN')}, median ${a.views_per_post.median.toLocaleString('en-IN')} views/post`
    ),
    '',
    plan.disclaimer || '',
  ];

  const url = process.env.EMAIL_API_URL.trim();
  const apiKey = process.env.EMAIL_API_KEY.trim();
  const fromEmail = process.env.EMAIL_FROM?.trim() || 'noreply@spenditright.app';
  const isBrevo = url.includes('brevo.com');

  const rowsHtml = (plan.allocations || [])
    .map(
      (a) =>
        `<tr>
          <td style="padding:8px 10px;border-bottom:1px solid #E1E5EC;">${a.name}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #E1E5EC;text-transform:capitalize;">${a.band}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #E1E5EC;text-align:right;">${a.posts}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #E1E5EC;text-align:right;">₹${a.cost_inr.toLocaleString('en-IN')}</td>
        </tr>`
    )
    .join('');

  const logoUrl = getPublicLogoUrl();
  const logoCell = logoUrl
    ? `<td style="width:40px;height:40px;border-radius:8px;overflow:hidden;background:#171A21;vertical-align:middle;"><img src="${logoUrl}" width="40" height="40" alt="Spend It Right" style="display:block;border-radius:8px;border:1px solid #2D323E;" /></td>`
    : `<td style="width:38px;height:38px;border-radius:8px;border:1px solid #3457D5;background:#1F232C;text-align:center;vertical-align:middle;font-family:Georgia,serif;font-size:20px;font-weight:700;color:#8AA2FF;">&#8377;</td>`;

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #E1E5EC;border-radius:8px;overflow:hidden;background:#FAFBFC;color:#1D2430;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#171A21;">
      <tr>
        <td style="padding:20px 24px;">
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr>
              ${logoCell}
              <td style="padding-left:12px;vertical-align:middle;">
                <div style="color:#E8EBF2;font-size:18px;font-weight:700;line-height:1.2;">Spend It Right</div>
                <div style="color:#9AA3B5;font-size:12px;margin-top:2px;">Approved Campaign Plan · ${plan.id}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;font-size:14px;">Your influencer budget plan has been approved. Here is your summary:</p>
      <div style="background:#F1F3F6;border:1px solid #E1E5EC;border-radius:6px;padding:12px 16px;margin-bottom:20px;font-size:13px;">
        <strong>Budget:</strong> ₹${plan.budget_inr.toLocaleString('en-IN')} &nbsp;|&nbsp;
        <strong>Spent:</strong> ₹${plan.spent_inr.toLocaleString('en-IN')} &nbsp;|&nbsp;
        <strong>Unspent:</strong> ₹${plan.unspent_inr.toLocaleString('en-IN')}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#F1F3F6;text-align:left;">
            <th style="padding:8px 10px;">Creator</th>
            <th style="padding:8px 10px;">Band</th>
            <th style="padding:8px 10px;text-align:right;">Posts</th>
            <th style="padding:8px 10px;text-align:right;">Cost</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <p style="margin:20px 0 0;font-size:11px;color:#677083;">${plan.disclaimer || ''}</p>
    </div>
  </div>`;

  const res = await fetch(url, {
    method: 'POST',
    headers: isBrevo
      ? { 'Content-Type': 'application/json', 'api-key': apiKey }
      : { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(
      isBrevo
        ? {
            sender: { name: 'Spend It Right', email: fromEmail },
            to: [{ email: to }],
            subject: `Approved Campaign Plan (${plan.id})`,
            textContent: lines.join('\n'),
            htmlContent: html,
          }
        : {
            from: fromEmail,
            to: [to],
            subject: `Approved Campaign Plan (${plan.id})`,
            text: lines.join('\n'),
            html,
          }
    ),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[Email] Failed:', res.status, errText);
    return { sent: false, reason: `Email API returned ${res.status}` };
  }
  return { sent: true };
}
