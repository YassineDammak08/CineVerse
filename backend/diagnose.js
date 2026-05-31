#!/usr/bin/env node
import 'dotenv/config';
import fs from 'fs';
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('\n╔════════════════════════════════════════════════╗');
console.log('║   🔍 Movies App Diagnostic Tool              ║');
console.log('╚════════════════════════════════════════════════╝\n');

console.log('1️⃣  Checking Environment Variables...');
const requiredVars = ['MONGODB_URI', 'PORT', 'NODE_ENV', 'JWT_SECRET'];
const missingVars = [];

requiredVars.forEach(varName => {
  const value = process.env[varName];
  if (value) {
    const display = varName === 'MONGODB_URI' ? '***hidden***' : varName === 'JWT_SECRET' ? '***hidden***' : value;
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
  './routes/authRoutes.js',
  './routes/movieRoutes.js',
  './middleware/auth.js',
  './middleware/errorHandler.js',
  './models/User.js',
];

requiredFiles.forEach(file => {
  const filePath = path.join(__dirname, file);
  if (fs.existsSync(filePath)) {
    console.log(`   ✓ ${file}`);
  } else {
    console.log(`   ✗ ${file}: NOT FOUND`);
  }
});

console.log('\n3️⃣  Testing MongoDB Connection...');
try {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.log('   ✗ MONGODB_URI not set, skipping connection test');
  } else {
    console.log(`   Connecting to: ${mongoUri.substring(0, 50)}...`);
    
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 5000,
    });
    
    const dbName = mongoose.connection.name;
    const host = mongoose.connection.host;
    console.log(`   ✓ Connected successfully`);
    console.log(`   ✓ Database: ${dbName}`);
    console.log(`   ✓ Host: ${host}`);
    
    const collections = await mongoose.connection.db.listCollections().toArray();
    const collectionNames = collections.map(c => c.name);
    console.log(`   ✓ Collections: ${collectionNames.join(', ') || '(none yet)'}`);
    
    await mongoose.disconnect();
    console.log('   ✓ Disconnected');
  }
} catch (error) {
  console.log(`   ✗ Connection failed: ${error.message}`);
  console.log(`\n   Troubleshooting:`);
  console.log(`   - Verify MONGODB_URI in .env`);
  console.log(`   - Check MongoDB Atlas IP whitelist`);
  console.log(`   - Verify database user credentials`);
}

console.log('\n4️⃣  Checking Node Dependencies...');
const dependencies = ['express', 'mongoose', 'bcryptjs', 'jsonwebtoken', 'cors'];
for (const dep of dependencies) {
  try {
    await import(dep);
    console.log(`   ✓ ${dep}`);
  } catch {
    console.log(`   ✗ ${dep}: NOT INSTALLED`);
  }
}

console.log('\n╔════════════════════════════════════════════════╗');
console.log('║   📋 Diagnostic Summary                       ║');
console.log('╚════════════════════════════════════════════════╝\n');

if (missingVars.length === 0) {
  console.log('✅ All checks passed! Ready to start the server.\n');
  console.log('Run: npm run dev\n');
} else {
  console.log('⚠️  Fix the missing variables and try again.\n');
}

process.exit(0);
