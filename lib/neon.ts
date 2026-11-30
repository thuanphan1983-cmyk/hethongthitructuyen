import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

export const REQUIRED_TABLES = [
  'classes',
  'students',
  'exams',
  'exam_questions',
  'exam_assignments',
  'submissions',
] as const;

let cachedUrl = '';
let cachedSql: NeonQueryFunction<false, false> | null = null;

export function getNeonConnectionUrl(): string {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.POSTGRES_URL_NON_POOLING,
  ];

  for (const candidate of candidates) {
    if (candidate && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
}

export function isNeonConfigured(): boolean {
  return Boolean(getNeonConnectionUrl());
}

export function getNeonSql(): NeonQueryFunction<false, false> {
  const url = getNeonConnectionUrl();
  if (!url) {
    throw new Error('Chưa cấu hình DATABASE_URL hoặc POSTGRES_URL cho Neon Postgres.');
  }

  if (cachedSql && cachedUrl === url) {
    return cachedSql;
  }

  cachedUrl = url;
  cachedSql = neon(url);
  return cachedSql;
}

export async function checkNeonHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  tablesReady: boolean;
  error?: string;
}> {
  if (!isNeonConfigured()) {
    return {
      configured: false,
      connected: false,
      tablesReady: false,
    };
  }

  try {
    const sql = getNeonSql();
    await sql.query('SELECT 1 AS ok');
    const tablesRes = await sql.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [REQUIRED_TABLES as unknown as string[]]
    );
    const foundNames = new Set(
      (tablesRes as Array<{ table_name: string }>).map((r) => r.table_name)
    );
    const tablesReady = REQUIRED_TABLES.every((t) => foundNames.has(t));
    return {
      configured: true,
      connected: true,
      tablesReady,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      tablesReady: false,
      error: err instanceof Error ? err.message : 'Không thể kết nối Neon Postgres.',
    };
  }
}
