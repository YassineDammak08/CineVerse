import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Movie from '../models/Movie.js';
import User from '../models/User.js';
import { protect, requireRole } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/validation.js';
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
    const db = mongoose.connection.db;
    const collections = db ? await db.listCollections().toArray() : [];
    const collectionNames = collections.map((item) => item.name).sort();

    const [usersCount, moviesCount] = await Promise.all([
      User.countDocuments(),
      Movie.countDocuments(),
    ]);

    res.json({
      database: {
        name: mongoose.connection.name,
        collections: collectionNames,
        counts: {
          users: usersCount,
          movies: moviesCount,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.json({ users });
  } catch (error) {
    next(error);
  }
});

router.get('/users/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password')
      .populate('likedMovies');

    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.json({
      user,
      likedMovies: user.likedMovies || [],
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/users/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    if (req.user._id.toString() === user._id.toString()) {
      res.status(400).json({ message: 'You cannot delete your own admin account' });
      return;
    }

    if (user.likedMovies?.length) {
      await Movie.updateMany(
        { _id: { $in: user.likedMovies } },
        {
          $inc: { likesCount: -1 },
          $pull: { likedBy: { userId: user._id } },
        },
      );

      await Movie.deleteMany({ _id: { $in: user.likedMovies }, likesCount: { $lte: 0 } });
    }

    await User.findByIdAndDelete(user._id);

    res.json({ message: 'User deleted and movie likes updated' });
  } catch (error) {
    next(error);
  }
});

router.get('/movies', async (req, res, next) => {
  try {
    await Movie.deleteMany({ likesCount: { $lte: 0 } });

    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const movies = await Movie.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('likedBy.userId', 'username email role');
    const total = await Movie.countDocuments();

    res.json({
      movies,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      total,
    });
  } catch (error) {
    next(error);
  }
});

router.put('/movies/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const parsed = updateMovieSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: 'Invalid update data', errors: parsed.error.flatten() });
      return;
    }

    const movie = await Movie.findByIdAndUpdate(req.params.id, parsed.data, { new: true });
    if (!movie) {
      res.status(404).json({ message: 'Movie not found' });
      return;
    }

    if ((movie.likesCount || 0) <= 0) {
      await User.updateMany({}, { $pull: { likedMovies: movie._id } });
      await Movie.findByIdAndDelete(movie._id);
      res.json({ deletedMovieId: movie._id, message: 'Movie deleted because likes reached zero' });
      return;
    }

    res.json({ movie });
  } catch (error) {
    next(error);
  }
});

router.delete('/movies/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const movie = await Movie.findByIdAndDelete(req.params.id);
    if (!movie) {
      res.status(404).json({ message: 'Movie not found' });
      return;
    }

    await User.updateMany({}, { $pull: { likedMovies: movie._id, watchLater: movie._id, watched: movie._id } });
    res.json({ message: 'Movie deleted' });
  } catch (error) {
    next(error);
  }
});

export default router;
