import 'dotenv/config';
import app from './app.js';
import { closeDatabase, connectDatabase, initializeSchema } from './config/db.js';
import { seedDefaultAdmin } from './config/seedAdmin.js';
import Movie from './models/Movie.js';

const PORT = process.env.PORT || 5000;
const DATABASE_URL = process.env.DATABASE_URL;

async function prepareDatabase() {
  if (!DATABASE_URL) {
    process.env.USE_DEMO_DATA = 'true';
    console.warn('PostgreSQL is not configured. Starting with local demo data.');
    return;
  }

  try {
    console.log('Connecting to PostgreSQL...');
    await connectDatabase(DATABASE_URL);
    await initializeSchema();
    process.env.USE_DEMO_DATA = 'false';
    console.log('PostgreSQL connected and schema ready.');

    try {
      await seedDefaultAdmin();
    } catch (seedError) {
      console.warn(`Admin seed warning: ${seedError.message}`);
    }

    try {
      const deletedCount = await Movie.deleteZeroLikeMovies();
      if (deletedCount) {
        console.log(`Cleaned up ${deletedCount} zero-like movie(s).`);
      }
    } catch (cleanupError) {
      console.warn(`Zero-like cleanup warning: ${cleanupError.message}`);
    }
  } catch (error) {
    if (process.env.NODE_ENV === 'production') {
      throw error;
    }

    process.env.USE_DEMO_DATA = 'true';
    console.warn('PostgreSQL is unavailable. Starting with local demo data instead.');
    console.warn(`Reason: ${error.message}`);
  }
}

async function startServer() {
  try {
    console.log('Starting Movies App Server');
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`Port: ${PORT}`);

    await prepareDatabase();

    const server = app.listen(PORT, () => {
      console.log(`API server running on http://localhost:${PORT}`);
      console.log(`CORS enabled for: ${process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'}`);

      if (process.env.USE_DEMO_DATA === 'true') {
        console.log('Demo mode is active.');
        console.log('User flow: register a new account in the app.');
        console.log('Admin flow: login with admin@cineverse.local and any 8+ character password.');
      }
    });

    server.on('error', (error) => {
      console.error('Server error:', error.message);
    });

    const shutdown = () => {
      server.close(async () => {
        await closeDatabase().catch(() => {});
        process.exit(0);
      });
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch (error) {
    console.error('Failed to start server.');
    console.error(error.message);
    await closeDatabase().catch(() => {});
    process.exit(1);
  }
}

startServer();
