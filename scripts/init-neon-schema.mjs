import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

function loadEnvLocal(rootDir) {
  const envPath = path.join(rootDir, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  const rootDir = process.cwd();
  loadEnvLocal(rootDir);

  const dbUrl =
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL;

  if (!dbUrl) {
    throw new Error('Missing DATABASE_URL / POSTGRES_URL in environment or .env.local');
  }

  const rawSchema = fs.readFileSync(path.join(rootDir, 'schema.sql'), 'utf8').replace(/\r\n/g, '\n');
  const marker = '-- =============================================================================\n-- Row Level Security';
  const markerIdx = rawSchema.indexOf(marker);
  const pgSchema = markerIdx > 0 ? rawSchema.slice(0, markerIdx) : rawSchema;

  const client = new Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    await client.query(pgSchema);
    const tables = await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
    );
    const indexes = await client.query(
      "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname"
    );
    console.log('NEON_TABLES:', tables.rows.map((r) => r.table_name).join(', '));
    console.log('NEON_INDEXES:', indexes.rows.map((r) => r.indexname).join(', '));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
