import 'dotenv/config';
import { closeDatabase, connectDatabase, initializeSchema, query } from './config/db.js';

console.log('🧪 Testing PostgreSQL Connection...');
console.log('DATABASE_URL:', process.env.DATABASE_URL ? '✓ Set' : '✗ Not set');
console.log('NODE_ENV:', process.env.NODE_ENV || 'development');
console.log('PORT:', process.env.PORT || 5000);

async function test() {
  try {
    console.log('\n📡 Attempting connection...');
    await connectDatabase(process.env.DATABASE_URL);
    await initializeSchema();

    const metaResult = await query(
      `SELECT current_database() AS db,
              inet_server_addr()::text AS host,
              inet_server_port() AS port,
              version() AS version`,
    );
    const tablesResult = await query(
      `SELECT tablename
       FROM pg_tables
       WHERE schemaname = 'public'
       ORDER BY tablename ASC`,
    );
    const countsResult = await query(
      `SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM movies) AS movies,
        (SELECT COUNT(*)::int FROM movie_likes) AS movie_likes`,
    );

    const meta = metaResult.rows[0];
    const counts = countsResult.rows[0];

    console.log('✅ PostgreSQL Connection: SUCCESS');
    console.log('📊 Database:', meta.db);
    console.log('🌍 Server:', `${meta.host || '127.0.0.1'}:${meta.port || 5432}`);
    console.log('🐘 Version:', meta.version.split(',')[0]);
    console.log('📚 Tables:', tablesResult.rows.map((r) => r.tablename).join(', ') || 'None yet');
    console.log('📈 Row counts:', `users=${counts.users}, movies=${counts.movies}, movie_likes=${counts.movie_likes}`);

    await closeDatabase();
    console.log('\n✅ All tests passed!');
    process.exit(0);
  } catch (error) {
    console.error('❌ PostgreSQL Connection FAILED');
    console.error('Error:', error.message);
    console.error('\nTroubleshooting:');
    console.error('1. Ensure PostgreSQL container is running: docker compose up -d');
    console.error('2. Check DATABASE_URL in .env is correct');
    console.error('3. Verify credentials and port (5432) are reachable');
    await closeDatabase().catch(() => {});
    process.exit(1);
  }
}

test();
