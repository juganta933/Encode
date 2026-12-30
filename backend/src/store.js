import { MongoClient } from 'mongodb';
import { generateDemoPosts, loadPostsFromCsv } from './csv.js';

let db = null;
let client = null;
let memoryPosts = [];
const memoryBriefs = new Map();
const memoryPlans = new Map();

export async function initStore() {
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (mongoUri) {
    client = new MongoClient(mongoUri);
    await client.connect();
    db = client.db();
    console.log('Connected to MongoDB');
    return;
  }

  const csvPath = process.env.CSV_PATH?.trim();
  if (csvPath) {
    memoryPosts = loadPostsFromCsv(csvPath);
    console.log(`Loaded ${memoryPosts.length} posts from CSV (${csvPath})`);
  } else {
    memoryPosts = generateDemoPosts();
    console.log(`Loaded ${memoryPosts.length} demo posts in memory mode`);
  }
}

export function isDbConnected() {
  return db !== null;
}

export async function getPostsBefore(asOfDate) {
  if (db) {
    return db
      .collection('posts')
      .find({ post_date: { $lt: asOfDate } })
      .toArray();
  }
  return memoryPosts.filter((p) => p.post_date < asOfDate);
}

export async function saveBrief(brief) {
  if (db) {
    await db.collection('briefs').insertOne({ ...brief });
    return brief;
  }
  memoryBriefs.set(brief.id, brief);
  return brief;
}

export async function getBrief(id) {
  if (db) {
    const doc = await db.collection('briefs').findOne({ id });
    if (doc) delete doc._id;
    return doc;
  }
  return memoryBriefs.get(id) || null;
}

export async function savePlan(plan) {
  if (db) {
    await db.collection('plans').insertOne({ ...plan });
    return plan;
  }
  memoryPlans.set(plan.id, plan);
  return plan;
}

export async function getPlan(id) {
  if (db) {
    const doc = await db.collection('plans').findOne({ id });
    if (doc) delete doc._id;
    return doc;
  }
  return memoryPlans.get(id) || null;
}

export async function updatePlan(id, patch) {
  if (db) {
    const result = await db
      .collection('plans')
      .findOneAndUpdate({ id }, { $set: patch }, { returnDocument: 'after' });
    if (result) delete result._id;
    return result;
  }
  const existing = memoryPlans.get(id);
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  memoryPlans.set(id, updated);
  return updated;
}

export async function closeStore() {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}
