import mongoose from 'mongoose';
import Movie from '../models/Movie.js';
import User from '../models/User.js';
import { fetchMovieDetails, fetchMoviePage, getGenreCatalog, normalizeMovie } from './tmdb.js';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 2000;
const API_PAGE_SIZE = 20;

const FALLBACK_GENRES = [
  { id: 28, name: 'Action' },
  { id: 12, name: 'Adventure' },
  { id: 16, name: 'Animation' },
  { id: 35, name: 'Comedy' },
  { id: 18, name: 'Drama' },
  { id: 878, name: 'Science Fiction' },
  { id: 53, name: 'Thriller' },
];

async function upsertMovies(movies) {
  if (!movies.length) {
    return [];
  }

  const records = await Promise.all(movies.map((movie) => Movie.findOneAndUpdate(
    { tmdbId: movie.tmdbId },
    {
      $set: {
        tmdbId: movie.tmdbId,
        title: movie.title,
        poster_path: movie.poster_path,
        backdrop_path: movie.backdrop_path,
        overview: movie.overview,
        genre_ids: movie.genre_ids,
        vote_average: movie.vote_average,
        release_date: movie.release_date,
        original_language: movie.original_language,
        popularity: movie.popularity,
      },
      $setOnInsert: { likesCount: 0 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )));

  return records;
}

function buildGenreNameLookup(genres) {
  return new Map(genres.map((genre) => [genre.id, genre.name]));
}

async function fetchMoviesFromApi({ page = 1, limit = DEFAULT_PAGE_SIZE, search = '', genre = 'All', sort = 'popularity', genres = [] }) {
  const requestedLimit = Math.max(1, Math.min(MAX_PAGE_SIZE, Number(limit) || DEFAULT_PAGE_SIZE));
  const normalizedPage = Math.max(1, Number(page) || 1);
  const startIndex = (normalizedPage - 1) * requestedLimit;
  const firstApiPage = Math.floor(startIndex / API_PAGE_SIZE) + 1;
  const firstApiOffset = startIndex % API_PAGE_SIZE;

  let apiPage = firstApiPage;
  let skip = firstApiOffset;
  let totalApiPages = firstApiPage;
  let totalApiResults = 0;
  const collected = [];

  const matchedGenre = genre && genre !== 'All'
    ? genres.find((item) => item.name === genre)
    : null;

  while (collected.length < requestedLimit && apiPage <= totalApiPages) {
    const response = await fetchMoviePage({ page: apiPage, search, sort });
    totalApiPages = Number(response.total_pages || apiPage);
    totalApiResults = Number(response.total_results || 0);

    let normalizedMovies = (response.results || []).map(normalizeMovie);

    if (matchedGenre) {
      normalizedMovies = normalizedMovies.filter((movie) => (movie.genre_ids || []).includes(matchedGenre.id));
    }

    if (skip > 0) {
      normalizedMovies = normalizedMovies.slice(skip);
      skip = 0;
    }

    const remaining = requestedLimit - collected.length;
    collected.push(...normalizedMovies.slice(0, remaining));
    apiPage += 1;
  }

  return {
    movies: collected,
    totalPages: Math.max(1, Math.ceil(totalApiResults / requestedLimit)),
    totalResults: totalApiResults,
    page: normalizedPage,
  };
}

async function attachMovieSocialData(movies) {
  if (!movies.length) {
    return movies;
  }

  const tmdbIds = movies.map((movie) => movie.tmdbId).filter(Boolean);
  const persistedMovies = tmdbIds.length
    ? await Movie.find({ tmdbId: { $in: tmdbIds } })
    : [];

  const persistedByTmdbId = new Map(persistedMovies.map((movie) => [movie.tmdbId, movie]));

  return movies.map((movie) => {
    const persisted = persistedByTmdbId.get(movie.tmdbId);

    if (!persisted) {
      return {
        ...movie,
        likesCount: 0,
        likedBy: [],
      };
    }

    return {
      ...movie,
      _id: persisted._id,
      likesCount: persisted.likesCount || 0,
      likedBy: persisted.likedBy || [],
    };
  });
}

export async function listMovies({ page = 1, limit = DEFAULT_PAGE_SIZE, search = '', genre = '', sort = 'popularity' }) {
  let genres = FALLBACK_GENRES;
  try {
    const remoteGenres = await getGenreCatalog();
    if (Array.isArray(remoteGenres) && remoteGenres.length > 0) {
      genres = remoteGenres;
    }
  } catch {
    genres = FALLBACK_GENRES;
  }

  const result = await fetchMoviesFromApi({ page, limit, search, genre, sort, genres });

  const moviesWithSocialData = await attachMovieSocialData(result.movies);

  return {
    ...result,
    genres,
    genreLookup: buildGenreNameLookup(genres),
    movies: moviesWithSocialData,
  };
}

export async function getMovieByIdentifier(identifier) {
  let movie = null;
  const rawIdentifier = String(identifier);

  if (/^\d+$/.test(rawIdentifier)) {
    movie = await Movie.findOne({ tmdbId: Number(rawIdentifier) });
  } else if (mongoose.Types.ObjectId.isValid(rawIdentifier)) {
    movie = await Movie.findById(rawIdentifier);
  }

  if (movie) {
    return movie.toObject();
  }

  const tmdbMovie = await fetchMovieDetails(rawIdentifier);
  const normalized = normalizeMovie({
    ...tmdbMovie,
    genre_ids: Array.isArray(tmdbMovie.genres)
      ? tmdbMovie.genres.map((genre) => genre.id)
      : tmdbMovie.genre_ids,
  });
  const created = await upsertMovies([normalized]);
  return created[0].toObject();
}

export async function toggleLike(userId, identifier) {
  const user = await User.findById(userId);
  if (!user) {
    throw new Error('User not found');
  }

  let movie = await getMovieByIdentifier(identifier);
  if (!movie) {
    throw new Error('Movie not found');
  }

  const movieId = movie._id instanceof mongoose.Types.ObjectId ? movie._id : new mongoose.Types.ObjectId(movie._id);
  const userObjectId = userId instanceof mongoose.Types.ObjectId ? userId : new mongoose.Types.ObjectId(userId);
  
  const isLiked = user.likedMovies.some((likedMovieId) => likedMovieId.toString() === movieId.toString());

  if (isLiked) {
    user.likedMovies = user.likedMovies.filter((likedMovieId) => likedMovieId.toString() !== movieId.toString());
    const decrementedMovie = await Movie.findByIdAndUpdate(movieId, {
      $inc: { likesCount: -1 },
      $pull: { likedBy: { userId: userObjectId } },
    }, { new: true });

    if (decrementedMovie && decrementedMovie.likesCount <= 0) {
      await Movie.findByIdAndDelete(movieId);
    }
  } else {
    user.likedMovies.push(movieId);
    await Movie.findByIdAndUpdate(movieId, {
      $inc: { likesCount: 1 },
      $addToSet: { likedBy: { userId: userObjectId, userEmail: user.email } },
    });
  }

  await user.save();
  const updatedMovie = await Movie.findById(movieId);

  return {
    liked: !isLiked,
    movie: updatedMovie
      ? updatedMovie.toObject()
      : {
        ...movie,
        likesCount: 0,
        likedBy: [],
      },
  };
}

export async function buildProfile(userId) {
  const user = await User.findById(userId)
    .select('-password')
    .populate('likedMovies');

  if (!user) {
    return null;
  }

  return user.toObject();
}

export async function buildRecommendations(userId, limit = 12) {
  const user = await User.findById(userId).populate('likedMovies');
  if (!user) {
    return [];
  }

  const likedGenreIds = new Set();
  const excludedIds = new Set();

  user.likedMovies.forEach((movie) => {
    excludedIds.add(movie._id.toString());
    (movie.genre_ids || []).forEach((genreId) => likedGenreIds.add(genreId));
  });

  const genreFilter = likedGenreIds.size > 0 ? { genre_ids: { $in: Array.from(likedGenreIds) } } : {};
  const baseQuery = {
    _id: { $nin: Array.from(excludedIds) },
    ...genreFilter,
  };

  const recommendations = await Movie.find(baseQuery)
    .sort({ likesCount: -1, vote_average: -1, popularity: -1, createdAt: -1 })
    .limit(limit);

  if (recommendations.length >= limit || likedGenreIds.size === 0) {
    return recommendations;
  }

  const fallback = await Movie.find({ _id: { $nin: Array.from(excludedIds) } })
    .sort({ likesCount: -1, vote_average: -1, popularity: -1, createdAt: -1 })
    .limit(limit - recommendations.length);

  const merged = [...recommendations, ...fallback];
  const unique = new Map(merged.map((movie) => [movie._id.toString(), movie]));
  return Array.from(unique.values()).slice(0, limit);
}

export async function adminStats() {
  const [totalUsers, totalMovies, totalLikes] = await Promise.all([
    User.countDocuments(),
    Movie.countDocuments(),
    Movie.aggregate([{ $group: { _id: null, totalLikes: { $sum: '$likesCount' } } }]),
  ]);

  return {
    totalUsers,
    totalMovies,
    totalLikes: totalLikes[0]?.totalLikes || 0,
  };
}

export async function seedCatalog({ pages } = {}) {
  return { skipped: true, reason: 'Catalog seeding is disabled. Movies come from external API; DB stores interactions only.' };
}
