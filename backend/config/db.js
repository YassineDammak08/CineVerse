import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Pool } from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, '../db/schema.sql');

let pool = null;

function buildPoolConfig(connectionString) {
  const useSsl = process.env.PGSSL === 'true' || /sslmode=require/i.test(connectionString);

  return {
    connectionString,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

export async function connectDatabase(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error('DATABASE_URL is required in environment variables');
  }

  if (pool) {
    await pool.query('SELECT 1');
    return pool;
  }

  const nextPool = new Pool(buildPoolConfig(connectionString));
  nextPool.on('error', (error) => {
    console.error('Unexpected PostgreSQL pool error:', error.message);
  });

  try {
    await nextPool.query('SELECT 1');
    pool = nextPool;
    console.log('✓ PostgreSQL connected successfully');
    return pool;
  } catch (error) {
    await nextPool.end().catch(() => {});
    console.error('✗ PostgreSQL connection failed:', error.message);
    console.error('PostgreSQL URL format check - should be: postgresql://user:password@host:5432/database');
    throw error;
  }
}

export function getPool() {
  if (!pool) {
    throw new Error('PostgreSQL pool is not initialized. Call connectDatabase() first.');
  }

  return pool;
}

export function query(text, params = []) {
  return getPool().query(text, params);
}

export async function withTransaction(callback) {
  const client = await getPool().connect();

  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function initializeSchema() {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  await getPool().query(schemaSql);
}

export async function checkDatabaseHealth() {
  if (!pool) {
    return { connected: false, database: null };
  }

  try {
    const result = await pool.query('SELECT current_database() AS name');
    return {
      connected: true,
      database: result.rows[0]?.name || null,
    };
  } catch (error) {
    return {
      connected: false,
      database: null,
      error: error.message,
    };
  }
}

export async function closeDatabase() {
  if (!pool) return;

  const activePool = pool;
  pool = null;
  await activePool.end();
}
