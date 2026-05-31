import { Router } from 'express';
import { z } from 'zod';
import Movie from '../models/Movie.js';
import { optionalAuth, protect, requireRole } from '../middleware/auth.js';
import { buildRecommendations, getMovieByIdentifier, listMovies, toggleLike } from '../services/movieCatalog.js';

const router = Router();

const movieSchema = z.object({
  tmdbId: z.number(),
  title: z.string().min(1),
  poster_path: z.string().optional().default(''),
  backdrop_path: z.string().optional().default(''),
  overview: z.string().optional().default(''),
  genre_ids: z.array(z.number()).optional().default([]),
  vote_average: z.number().optional().default(0),
  release_date: z.string().optional().default(''),
  original_language: z.string().optional().default('en'),
  popularity: z.number().optional().default(0),
});

router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const search = String(req.query.search || '');
    const genre = String(req.query.genre || 'All');
    const sort = String(req.query.sort || 'popularity');

    const data = await listMovies({ page, limit, search, genre, sort });
    res.json(data);
  } catch (error) {
    next(error);
  }
});

router.get('/recommended', protect, async (req, res, next) => {
  try {
    const movies = await buildRecommendations(req.user._id);
    res.json({ movies: movies.map((movie) => movie.toObject()) });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const movie = await getMovieByIdentifier(req.params.id);
    if (!movie) {
      res.status(404).json({ message: 'Movie not found' });
      return;
    }

    res.json({ movie });
  } catch (error) {
    next(error);
  }
});

router.post('/', protect, requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = movieSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: 'Invalid movie data', errors: parsed.error.flatten() });
      return;
    }

    const movie = await Movie.findOneAndUpdate(
      { tmdbId: parsed.data.tmdbId },
      {
        $set: parsed.data,
        $setOnInsert: { likesCount: 0 },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    res.status(201).json({ movie });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/like', protect, async (req, res, next) => {
  try {
    const result = await toggleLike(req.user._id, req.params.id);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

export default router;
