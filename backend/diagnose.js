#!/usr/bin/env node
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { closeDatabase, connectDatabase, initializeSchema, query } from './config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('\n╔════════════════════════════════════════════════╗');
console.log('║   🔍 CineVerse PostgreSQL Diagnostic Tool      ║');
console.log('╚════════════════════════════════════════════════╝\n');

console.log('1️⃣  Checking Environment Variables...');
const requiredVars = ['DATABASE_URL', 'PORT', 'NODE_ENV', 'JWT_SECRET'];
const missingVars = [];

requiredVars.forEach((varName) => {
  const value = process.env[varName];
  if (value) {
    const display = varName === 'DATABASE_URL' || varName === 'JWT_SECRET' ? '***hidden***' : value;
    console.log(`   ✓ ${varName}: ${display}`);
  } else {
    console.log(`   ✗ ${varName}: MISSING`);
    missingVars.push(varName);
  }
});

if (missingVars.length > 0) {
  console.log(`\n⚠️  Missing variables: ${missingVars.join(', ')}`);
}

console.log('\n2️⃣  Checking Required Files...');
const requiredFiles = [
  './app.js',
  './config/db.js',
  './config/seedAdmin.js',
  './db/schema.sql',
  './routes/authRoutes.js',
  './routes/movieRoutes.js',
  './routes/userRoutes.js',
  './routes/adminRoutes.js',
  './middleware/auth.js',
  './middleware/validation.js',
  './middleware/errorHandler.js',
  './models/User.js',
  './models/Movie.js',
];

let missingFiles = 0;
requiredFiles.forEach((file) => {
  const filePath = path.join(__dirname, file);
  if (fs.existsSync(filePath)) {
    console.log(`   ✓ ${file}`);
  } else {
    console.log(`   ✗ ${file}: NOT FOUND`);
    missingFiles += 1;
  }
});

console.log('\n3️⃣  Testing PostgreSQL Connection...');
let dbConnected = false;
try {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.log('   ✗ DATABASE_URL not set, skipping connection test');
  } else {
    await connectDatabase(dbUrl);
    await initializeSchema();

    const metaResult = await query('SELECT current_database() AS name, version() AS version');
    const tablesResult = await query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename ASC`,
    );

    const meta = metaResult.rows[0];
    console.log('   ✓ Connected successfully');
    console.log(`   ✓ Database: ${meta.name}`);
    console.log(`   ✓ Version: ${meta.version.split(',')[0]}`);
    console.log(`   ✓ Tables: ${tablesResult.rows.map((r) => r.tablename).join(', ') || '(none yet)'}`);

    await closeDatabase();
    console.log('   ✓ Disconnected');
    dbConnected = true;
  }
} catch (error) {
  console.log(`   ✗ Connection failed: ${error.message}`);
  console.log('\n   Troubleshooting:');
  console.log('   - Start PostgreSQL container: docker compose up -d');
  console.log('   - Verify DATABASE_URL in .env');
  console.log('   - Check PostgreSQL credentials and port 5432');
}

console.log('\n4️⃣  Checking Node Dependencies...');
const dependencies = ['express', 'pg', 'bcryptjs', 'jsonwebtoken', 'cors', 'zod'];
let missingDeps = 0;
for (const dep of dependencies) {
  try {
    await import(dep);
    console.log(`   ✓ ${dep}`);
  } catch {
    console.log(`   ✗ ${dep}: NOT INSTALLED`);
    missingDeps += 1;
  }
}

console.log('\n╔════════════════════════════════════════════════╗');
console.log('║   📋 Diagnostic Summary                        ║');
console.log('╚════════════════════════════════════════════════╝\n');

if (missingVars.length === 0 && missingFiles === 0 && missingDeps === 0 && dbConnected) {
  console.log('✅ All checks passed! Ready to start the server.\n');
  console.log('Run: npm run dev\n');
  process.exit(0);
} else {
  console.log('⚠️  Resolve the reported issues above and try again.\n');
  process.exit(1);
}
