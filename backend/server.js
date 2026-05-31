import 'dotenv/config';
import app from './app.js';
import { connectDatabase } from './config/db.js';
import { seedDefaultAdmin } from './config/seedAdmin.js';
import Movie from './models/Movie.js';

const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI;

async function prepareDatabase() {
  if (!MONGODB_URI) {
    process.env.USE_DEMO_DATA = 'true';
    console.warn('MongoDB is not configured. Starting with local demo data.');
    return;
  }

  try {
    console.log('Connecting to MongoDB...');
    await connectDatabase(MONGODB_URI);
    process.env.USE_DEMO_DATA = 'false';
    console.log('MongoDB connected successfully.');

    try {
      await seedDefaultAdmin();
    } catch (seedError) {
      console.warn(`Admin seed warning: ${seedError.message}`);
    }

    try {
      const cleanupResult = await Movie.deleteMany({ likesCount: { $lte: 0 } });
      if (cleanupResult.deletedCount) {
        console.log(`Cleaned up ${cleanupResult.deletedCount} zero-like movie(s).`);
      }
    } catch (cleanupError) {
      console.warn(`Zero-like cleanup warning: ${cleanupError.message}`);
    }
  } catch (error) {
    if (process.env.NODE_ENV === 'production') {
      throw error;
    }

    process.env.USE_DEMO_DATA = 'true';
    console.warn('MongoDB is unavailable. Starting with local demo data instead.');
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

    process.on('SIGTERM', () => {
      server.close(() => process.exit(0));
    });

    process.on('SIGINT', () => {
      server.close(() => process.exit(0));
    });
  } catch (error) {
    console.error('Failed to start server.');
    console.error(error.message);
    process.exit(1);
  }
}

startServer();
