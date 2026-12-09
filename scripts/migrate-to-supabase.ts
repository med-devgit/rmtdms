import 'dotenv/config';
import { Pool } from 'pg';

const sourceUrl = process.env.SOURCE_DATABASE_URL || process.env.DATABASE_URL;
const targetUrl = process.env.SUPABASE_DATABASE_URL || process.env.TARGET_DATABASE_URL;

if (!sourceUrl) {
  console.error('Missing SOURCE_DATABASE_URL (or DATABASE_URL in .env).');
  process.exit(1);
}

if (!targetUrl) {
  console.error('Missing SUPABASE_DATABASE_URL. Set it before running this script.');
  console.error('Example (PowerShell):');
  console.error('  $env:SUPABASE_DATABASE_URL="postgresql://postgres.xxx:YOUR_PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"');
  console.error('  npx tsx scripts/migrate-to-supabase.ts');
  process.exit(1);
}

if (sourceUrl === targetUrl) {
  console.error('SOURCE_DATABASE_URL and SUPABASE_DATABASE_URL are identical. Aborting.');
  process.exit(1);
}

const isLocalHost = (urlString: string) => {
  const { hostname } = new URL(urlString);
  return hostname === 'localhost' || hostname === '127.0.0.1';
};

const sourcePool = new Pool({
  connectionString: sourceUrl,
  ssl: isLocalHost(sourceUrl) ? undefined : { rejectUnauthorized: false },
});

const targetPool = new Pool({
  connectionString: targetUrl,
  ssl: isLocalHost(targetUrl) ? undefined : { rejectUnauthorized: false },
  max: 3,
});

interface TableSpec {
  name: string;
  columns: string[];
  jsonColumns: Set<string>;
}

const TABLES: TableSpec[] = [
  {
    name: 'app_users',
    columns: ['id', 'name', 'username', 'email', 'role', 'status', 'department', 'password_hash', 'must_change_password', 'last_login', 'created_at'],
    jsonColumns: new Set(),
  },
  {
    name: 'contact_records',
    columns: ['id', 'sku', 'name', 'category', 'price', 'stock', 'status', 'priority', 'customer', 'email', 'tags', 'notes', 'custom_fields', 'created_at', 'updated_at'],
    jsonColumns: new Set(['tags', 'custom_fields']),
  },
  {
    name: 'contact_batches',
    columns: ['id', 'name', 'description', 'owner', 'updated_at', 'year', 'accent', 'records', 'hidden_columns', 'groups'],
    jsonColumns: new Set(['records', 'hidden_columns', 'groups']),
  },
  {
    name: 'score_batches',
    columns: ['id', 'name', 'description', 'source_contact_batch_id', 'scores', 'deadlines', 'completion_dates', 'updated_at', 'year'],
    jsonColumns: new Set(['scores', 'deadlines', 'completion_dates']),
  },
  {
    name: 'quiz_batches',
    columns: ['id', 'name', 'description', 'source_contact_batch_id', 'results', 'updated_at', 'year'],
    jsonColumns: new Set(['results']),
  },
  {
    name: 'statistics_batches',
    columns: ['id', 'name', 'description', 'source_contact_batch_id', 'groups', 'updated_at', 'year'],
    jsonColumns: new Set(['groups']),
  },
];

const copyTable = async (spec: TableSpec) => {
  const columnList = spec.columns.join(', ');
  const { rows } = await sourcePool.query(`SELECT ${columnList} FROM ${spec.name}`);

  if (rows.length === 0) {
    console.log(`- ${spec.name}: 0 rows in source (skipped)`);
    return;
  }

  let inserted = 0;
  const placeholders = spec.columns
    .map((col, idx) => (spec.jsonColumns.has(col) ? `$${idx + 1}::jsonb` : `$${idx + 1}`))
    .join(', ');
  const insertSql = `INSERT INTO ${spec.name} (${columnList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

  for (const row of rows) {
    const values = spec.columns.map((col) => {
      const value = row[col];
      if (spec.jsonColumns.has(col)) {
        return JSON.stringify(value ?? (col === 'custom_fields' || col === 'scores' || col === 'deadlines' || col === 'completion_dates' || col === 'results' ? {} : []));
      }
      return value;
    });
    const result = await targetPool.query(insertSql, values);
    inserted += result.rowCount || 0;
  }

  console.log(`- ${spec.name}: ${inserted} inserted / ${rows.length} total in source (${rows.length - inserted} already existed)`);
};

const run = async () => {
  console.log('Connecting to local PostgreSQL and Supabase...');
  await sourcePool.query('SELECT 1');
  await targetPool.query('SELECT 1');
  console.log('Connected! Copying tables...\n');

  for (const table of TABLES) {
    await copyTable(table);
  }

  console.log('\nMigration complete!');
};

run()
  .catch((error) => {
    console.error('\nMigration failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sourcePool.end().catch(() => undefined);
    await targetPool.end().catch(() => undefined);
  });
