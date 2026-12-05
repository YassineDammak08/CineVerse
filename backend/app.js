import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import { checkDatabaseHealth } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import movieRoutes from './routes/movieRoutes.js';
import userRoutes from './routes/userRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import demoRoutes from './routes/demoRoutes.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

const app = express();

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error('CORS blocked'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

const genericLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 250 });

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  message: 'Too many admin requests, please try again later.',
});

const authLimit = Number(process.env.AUTH_RATE_LIMIT || (process.env.NODE_ENV === 'production' ? 10 : 200));
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: authLimit,
  message: 'Too many authentication attempts, please try again later.',
});

app.use(genericLimiter);

app.get('/api/health', async (req, res) => {
  try {
    if (process.env.USE_DEMO_DATA === 'true') {
      res.json({
        status: 'ok',
        engine: 'demo-memory',
        database: 'demo-memory',
        message: 'Running with local demo data because PostgreSQL is unavailable.',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const health = await checkDatabaseHealth();

    res.status(health.connected ? 200 : 503).json({
      status: health.connected ? 'ok' : 'degraded',
      engine: 'postgresql',
      database: health.connected ? 'connected' : 'disconnected',
      databaseName: health.database,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      message: 'Health check failed',
      timestamp: new Date().toISOString(),
    });
  }
});

app.use('/api', (req, res, next) => {
  if (process.env.USE_DEMO_DATA === 'true') {
    demoRoutes(req, res, next);
    return;
  }

  next();
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/movies', movieRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminLimiter, adminRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
