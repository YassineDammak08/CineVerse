import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import Movie from '../models/Movie.js';
import User from '../models/User.js';
import { protect, requireRole } from '../middleware/auth.js';
import { validateUuid } from '../middleware/validation.js';
import { adminStats } from '../services/movieCatalog.js';

const router = Router();

const updateMovieSchema = z.object({
  title: z.string().min(1).optional(),
  poster_path: z.string().optional(),
  backdrop_path: z.string().optional(),
  overview: z.string().optional(),
  genre_ids: z.array(z.number()).optional(),
  vote_average: z.number().optional(),
  likesCount: z.number().int().min(0).optional(),
  release_date: z.string().optional(),
  original_language: z.string().optional(),
  popularity: z.number().optional(),
});

router.use(protect, requireRole('admin'));

router.get('/stats', async (req, res, next) => {
  try {
    const stats = await adminStats();
    res.json({ stats });
  } catch (error) {
    next(error);
  }
});

router.get('/database-info', async (req, res, next) => {
  try {
    const [dbInfoResult, tablesResult, usersCount, movieStats, likesCountResult] = await Promise.all([
      query('SELECT current_database() AS name, version() AS version'),
      query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename ASC`),
      User.countAll(),
      Movie.getStats(),
      query('SELECT COUNT(*)::int AS total FROM movie_likes'),
    ]);

    const tableNames = tablesResult.rows.map((row) => row.tablename);
    const dbMeta = dbInfoResult.rows[0] || {};

    res.json({
      database: {
        engine: 'PostgreSQL',
        name: dbMeta.name || 'cineverse',
        version: dbMeta.version || '',
        tables: tableNames,
        collections: tableNames,
        counts: {
          users: usersCount,
          movies: movieStats.totalMovies,
          movieLikes: likesCountResult.rows[0]?.total || 0,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const users = await User.listAll();
    res.json({ users });
  } catch (error) {
    next(error);
  }
});

router.get('/users/:id', validateUuid('id'), async (req, res, next) => {
  try {
    const [user, likedMovies] = await Promise.all([
      User.findById(req.params.id),
      Movie.getLikedByUserId(req.params.id),
    ]);

    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.json({
      user,
      likedMovies,
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/users/:id', validateUuid('id'), async (req, res, next) => {
  try {
    if (String(req.user.id) === String(req.params.id)) {
      res.status(400).json({ message: 'You cannot delete your own admin account' });
      return;
    }

    const deleted = await User.deleteUserAndReconcileLikes(req.params.id);
    if (!deleted) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.json({ message: 'User deleted and movie likes updated' });
  } catch (error) {
    next(error);
  }
});

router.get('/movies', async (req, res, next) => {
  try {
    await Movie.deleteZeroLikeMovies();

    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const result = await Movie.listAdminPaginated({ page, limit });

    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.put('/movies/:id', validateUuid('id'), async (req, res, next) => {
  try {
    const parsed = updateMovieSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: 'Invalid update data', errors: parsed.error.flatten() });
      return;
    }

    const result = await Movie.updateById(req.params.id, parsed.data);
    if (result.notFound) {
      res.status(404).json({ message: 'Movie not found' });
      return;
    }

    if (result.deletedMovieId) {
      res.json({
        deletedMovieId: result.deletedMovieId,
        message: 'Movie deleted because likes reached zero',
      });
      return;
    }

    res.json({ movie: result.movie });
  } catch (error) {
    next(error);
  }
});

router.delete('/movies/:id', validateUuid('id'), async (req, res, next) => {
  try {
    const deleted = await Movie.deleteById(req.params.id);
    if (!deleted) {
      res.status(404).json({ message: 'Movie not found' });
      return;
    }

    res.json({ message: 'Movie deleted' });
  } catch (error) {
    next(error);
  }
});

export default router;
