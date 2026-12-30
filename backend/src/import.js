import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { loadPostsFromCsv } from './csv.js';

async function main() {
  const mongoUri = process.env.MONGODB_URI?.trim();
  const csvPath = process.env.CSV_PATH?.trim();

  if (!mongoUri) {
    console.error('MONGODB_URI is required to import posts.');
    process.exit(1);
  }
  if (!csvPath) {
    console.error('CSV_PATH is required to import posts.');
    process.exit(1);
  }

  const posts = loadPostsFromCsv(csvPath);
  const client = new MongoClient(mongoUri);
  await client.connect();
  const db = client.db();
  const col = db.collection('posts');

  await col.deleteMany({});
  if (posts.length > 0) {
    await col.insertMany(posts);
  }
  await col.createIndex({ post_date: 1 });
  await col.createIndex({ creator_id: 1 });

  console.log(`Imported ${posts.length} posts into MongoDB.`);
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
