import fs from 'node:fs';
import path from 'node:path';

/**
 * RFC-4180-compatible full CSV parser (handles newlines inside quoted fields).
 */
function parseCsvRecords(content) {
  const records = [];
  let row = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (inQuotes) {
      if (ch === '"' && content[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(current);
      current = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && content[i + 1] === '\n') i++;
      row.push(current);
      if (row.some((cell) => cell.length > 0)) {
        records.push(row);
      }
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    records.push(row);
  }
  return records;
}

function parseTags(raw) {
  if (!raw) return [];
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw.replace(/'/g, '"'));
      if (Array.isArray(parsed)) return parsed.map((t) => String(t).trim()).filter(Boolean);
    } catch {
      // fall through
    }
  }
  return raw
    .split(/[;|,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Generate deterministic demo posts when no CSV file is provided.
 */
export function generateDemoPosts() {
  const creators = [
    { id: 'cr_001', name: 'Aarav Sharma', followers: 1450000, topic: 'skincare', tags: ['skincare', 'sunscreen', 'beauty', 'routine'] },
    { id: 'cr_002', name: 'Priya Nair', followers: 1120000, topic: 'beauty', tags: ['beauty', 'skincare', 'makeup', 'glow'] },
    { id: 'cr_003', name: 'Rohan Verma', followers: 520000, topic: 'tech', tags: ['tech', 'gadgets', 'review', 'unboxing'] },
    { id: 'cr_004', name: 'Ananya Gupta', followers: 410000, topic: 'skincare', tags: ['skincare', 'beauty', 'dermatology', 'spf'] },
    { id: 'cr_005', name: 'Vikram Patel', followers: 310000, topic: 'fitness', tags: ['fitness', 'health', 'workout', 'nutrition'] },
    { id: 'cr_006', name: 'Meera Iyer', followers: 185000, topic: 'skincare', tags: ['skincare', 'beauty', 'acne', 'sunscreen'] },
    { id: 'cr_007', name: 'Kabir Mehta', followers: 140000, topic: 'lifestyle', tags: ['lifestyle', 'skincare', 'grooming', 'travel'] },
    { id: 'cr_008', name: 'Sneha Reddy', followers: 92000, topic: 'beauty', tags: ['beauty', 'skincare', 'hydration', 'serum'] },
    { id: 'cr_009', name: 'Arjun Joshi', followers: 78000, topic: 'fitness', tags: ['fitness', 'outdoor', 'running', 'sunscreen'] },
    { id: 'cr_010', name: 'Diya Kapoor', followers: 64000, topic: 'skincare', tags: ['skincare', 'beauty', 'daily', 'minimal'] },
    { id: 'cr_011', name: 'Nikhil Rao', followers: 42000, topic: 'tech', tags: ['tech', 'apps', 'productivity', 'review'] },
    { id: 'cr_012', name: 'Ishita Sen', followers: 38000, topic: 'beauty', tags: ['beauty', 'skincare', 'college', 'budget'] },
    { id: 'cr_013', name: 'Siddharth Malhotra', followers: 29000, topic: 'grooming', tags: ['grooming', 'skincare', 'menswear', 'daily'] },
    { id: 'cr_014', name: 'Kavya Menon', followers: 21000, topic: 'skincare', tags: ['skincare', 'sunscreen', 'humidity', 'indian'] },
    { id: 'cr_015', name: 'Devansh Kulkarni', followers: 15000, topic: 'food', tags: ['food', 'cooking', 'recipes', 'streetfood'] },
    { id: 'cr_016', name: 'Riya Chatterjee', followers: 12500, topic: 'beauty', tags: ['beauty', 'skincare', 'affordable', 'haul'] },
    { id: 'cr_017', name: 'Aditya Singh', followers: 8500, topic: 'skincare', tags: ['skincare', 'sunscreen', 'honest', 'review'] },
    { id: 'cr_018', name: 'Pooja Deshmukh', followers: 7200, topic: 'beauty', tags: ['beauty', 'skincare', 'routine', 'morning'] },
    // Creators that will trigger exclusions or low trust in demo
    { id: 'cr_019', name: 'DrFake Claims', followers: 190000, topic: 'skincare', tags: ['skincare', 'beauty', 'medical claim', 'cure'] },
    { id: 'cr_020', name: 'BotBoosted', followers: 85000, topic: 'beauty', tags: ['beauty', 'skincare', 'giveaway', 'spam'] },
  ];

  const posts = [];
  const baseDate = new Date('2026-11-20T00:00:00Z');
  let postCounter = 1;

  for (const c of creators) {
    const numPosts = 12;
    for (let i = 0; i < numPosts; i++) {
      const d = new Date(baseDate.getTime() - i * 5 * 24 * 60 * 60 * 1000);
      const postDate = d.toISOString().slice(0, 10);
      const isShort = i % 3 !== 0;
      const baseViews = Math.round(c.followers * (0.12 + (i % 5) * 0.03));
      const isExcluded = c.id === 'cr_019' && i === 0;
      const isSpammy = c.id === 'cr_020';

      posts.push({
        post_id: `p_${String(postCounter++).padStart(4, '0')}`,
        creator_id: c.id,
        creator_name: c.name,
        followers: c.followers,
        post_date: postDate,
        title: isExcluded
          ? `Guaranteed medical claim cure for dark spots with ${c.topic}`
          : `${c.topic} tips #${i + 1} for daily routine`,
        tags: c.tags,
        views: isSpammy ? baseViews * (i % 2 === 0 ? 5 : 0.1) : baseViews,
        likes: isSpammy ? 12 : Math.round(baseViews * 0.045),
        duration_s: isShort ? 35 : 420,
        is_short: isShort,
      });
    }
  }
  return posts;
}

export function loadPostsFromCsv(csvPath) {
  const resolved = path.resolve(csvPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`CSV file not found at ${resolved}`);
  }
  const content = fs.readFileSync(resolved, 'utf8');
  const records = parseCsvRecords(content);
  if (records.length < 2) return [];

  const headers = records[0].map((h) => h.trim());
  const posts = [];

  for (let i = 1; i < records.length; i++) {
    const cols = records[i];
    const row = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = cols[j] ?? '';
    }
    const rawDate = row.post_date || row.date || '';
    const durationS = Number(row.duration_s || row.seconds || 0);
    posts.push({
      post_id: row.post_id || row.video_id || `csv_${i}`,
      creator_id: String(row.creator_id || '').trim(),
      creator_name: String(row.creator_name || row.name || row.creator_id || '').trim(),
      followers: Number(row.followers || 0),
      post_date: String(rawDate).slice(0, 10),
      title: String(row.title || ''),
      tags: parseTags(row.tags),
      views: Number(row.views || 0),
      likes: Number(row.likes || 0),
      duration_s: durationS,
      is_short:
        row.is_short === 'True' ||
        row.is_short === 'true' ||
        row.is_short === '1' ||
        durationS <= 60,
    });
  }
  return posts;
}
