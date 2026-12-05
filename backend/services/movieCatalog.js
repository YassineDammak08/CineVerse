import { withTransaction } from '../config/db.js';
import Movie, { formatMovie } from '../models/Movie.js';
import User from '../models/User.js';
import { isValidUuid } from '../middleware/validation.js';
import { fetchMovieDetails, fetchMoviePage, getGenreCatalog, normalizeMovie } from './tmdb.js';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 2000;
const API_PAGE_SIZE = 20;
const MAX_TMDB_DISCOVER_PAGE = 500;
const MAX_RECOMMENDATION_LIMIT = 60;

const FALLBACK_GENRES = [
  { id: 28, name: 'Action' },
  { id: 12, name: 'Adventure' },
  { id: 16, name: 'Animation' },
  { id: 35, name: 'Comedy' },
  { id: 18, name: 'Drama' },
  { id: 878, name: 'Science Fiction' },
  { id: 53, name: 'Thriller' },
];

function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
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
  const discoverGenres = !search && matchedGenre ? String(matchedGenre.id) : '';

  while (collected.length < requestedLimit && apiPage <= totalApiPages) {
    const response = await fetchMoviePage({ page: apiPage, search, sort, withGenres: discoverGenres });
    totalApiPages = Number(response.total_pages || apiPage);
    totalApiResults = Number(response.total_results || 0);

    let normalizedMovies = (response.results || []).map(normalizeMovie);

    if (matchedGenre && search) {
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

  const tmdbIds = movies.map((movie) => Number(movie.tmdbId)).filter(Boolean);
  const persistedMovies = tmdbIds.length
    ? await Movie.findByTmdbIds(tmdbIds, { includeLikes: true })
    : [];

  const persistedByTmdbId = new Map(persistedMovies.map((movie) => [movie.tmdbId, movie]));

  return movies.map((movie) => {
    const persisted = persistedByTmdbId.get(Number(movie.tmdbId));

    if (!persisted) {
      return {
        ...movie,
        id: null,
        likesCount: 0,
        likedBy: [],
      };
    }

    return {
      ...movie,
      id: persisted.id,
      likesCount: persisted.likesCount || 0,
      likedBy: persisted.likedBy || [],
    };
  });
}

async function loadGenresSafe() {
  try {
    const remoteGenres = await getGenreCatalog();
    if (Array.isArray(remoteGenres) && remoteGenres.length > 0) {
      return remoteGenres;
    }
  } catch {
    // Fallback to static genre catalog when TMDB genre request fails
  }

  return FALLBACK_GENRES;
}

export async function listMovies({ page = 1, limit = DEFAULT_PAGE_SIZE, search = '', genre = '', sort = 'popularity' }) {
  const genres = await loadGenresSafe();

  const result = await fetchMoviesFromApi({ page, limit, search, genre, sort, genres });
  const moviesWithSocialData = await attachMovieSocialData(result.movies);

  return {
    ...result,
    genres,
    genreLookup: buildGenreNameLookup(genres),
    movies: moviesWithSocialData,
  };
}

function normalizeTmdbDetails(tmdbMovie) {
  return normalizeMovie({
    ...tmdbMovie,
    genre_ids: Array.isArray(tmdbMovie.genres)
      ? tmdbMovie.genres.map((genre) => genre.id)
      : tmdbMovie.genre_ids,
  });
}

export async function getMovieByIdentifier(identifier, { persist = false } = {}) {
  const rawIdentifier = String(identifier || '').trim();

  if (/^\d+$/.test(rawIdentifier)) {
    const existing = await Movie.findByTmdbId(Number(rawIdentifier), { includeLikes: true });
    if (existing) {
      return existing;
    }

    const tmdbMovie = await fetchMovieDetails(rawIdentifier);
    const normalized = normalizeTmdbDetails(tmdbMovie);
    if (persist) {
      return Movie.upsert(normalized);
    }

    return {
      ...normalized,
      id: null,
      likesCount: 0,
      likedBy: [],
    };
  }

  if (isValidUuid(rawIdentifier)) {
    return Movie.findById(rawIdentifier, { includeLikes: true });
  }

  return null;
}

export async function toggleLike(userId, identifier) {
  const user = await User.findById(userId);
  if (!user) {
    throw createHttpError('User not found', 404);
  }

  const rawIdentifier = String(identifier || '').trim();
  let existingMovie = null;
  let tmdbMoviePayload = null;

  if (isValidUuid(rawIdentifier)) {
    existingMovie = await Movie.findById(rawIdentifier);
    if (!existingMovie) {
      throw createHttpError('Movie not found', 404);
    }
  } else if (/^\d+$/.test(rawIdentifier)) {
    existingMovie = await Movie.findByTmdbId(Number(rawIdentifier));
    if (!existingMovie) {
      const tmdbDetails = await fetchMovieDetails(rawIdentifier);
      tmdbMoviePayload = normalizeTmdbDetails(tmdbDetails);
    }
  } else {
    throw createHttpError('Invalid movie identifier', 400);
  }

  return withTransaction(async (client) => {
    let movieId = existingMovie?.id || null;

    if (!movieId) {
      const inserted = await Movie.upsert(tmdbMoviePayload, client);
      movieId = inserted.id;
    }

    const lockedResult = await client.query(
      'SELECT * FROM movies WHERE id = $1 FOR UPDATE',
      [movieId],
    );
    const movieRow = lockedResult.rows[0];

    if (!movieRow) {
      throw createHttpError('Movie not found', 404);
    }

    const deletedLike = await client.query(
      `DELETE FROM movie_likes
       WHERE user_id = $1 AND movie_id = $2
       RETURNING movie_id`,
      [user.id, movieRow.id],
    );

    const wasLiked = deletedLike.rowCount > 0;

    if (!wasLiked) {
      await client.query(
        `INSERT INTO movie_likes (user_id, movie_id, user_email)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, movie_id) DO NOTHING`,
        [user.id, movieRow.id, user.email],
      );
    }

    const updatedResult = await client.query(
      `UPDATE movies
       SET likes_count = (
         SELECT COUNT(*)::int
         FROM movie_likes
         WHERE movie_id = $1
       )
       WHERE id = $1
       RETURNING *`,
      [movieRow.id],
    );

    const updatedRow = updatedResult.rows[0];

    if (wasLiked && updatedRow.likes_count <= 0) {
      await client.query('DELETE FROM movies WHERE id = $1', [movieRow.id]);
      return {
        liked: false,
        movie: {
          ...formatMovie(updatedRow, []),
          id: null,
          likesCount: 0,
          likedBy: [],
        },
      };
    }

    const likesResult = await client.query(
      `SELECT user_id
       FROM movie_likes
       WHERE movie_id = $1
       ORDER BY created_at ASC`,
      [movieRow.id],
    );

    const likedBy = likesResult.rows.map((row) => ({ userId: row.user_id }));

    return {
      liked: !wasLiked,
      movie: formatMovie(updatedRow, likedBy),
    };
  });
}

export async function buildProfile(userId) {
  const user = await User.findById(userId);
  if (!user) {
    return null;
  }

  const likedMovies = await Movie.getLikedByUserId(userId);

  return {
    ...user,
    likedMovies,
  };
}

export async function buildRecommendations(userId, options = {}) {
  const safeLimit = Math.max(1, Math.min(MAX_RECOMMENDATION_LIMIT, Number(options.limit) || DEFAULT_PAGE_SIZE));
  const safePage = Math.max(1, Number(options.page) || 1);

  const [likedMovies, genres] = await Promise.all([
    Movie.getLikedByUserId(userId),
    loadGenresSafe(),
  ]);

  const genreNameById = buildGenreNameLookup(genres);
  const genreCounts = new Map();
  const excludedIds = [];
  const likedTmdbIds = new Set();

  likedMovies.forEach((movie) => {
    if (movie.id) excludedIds.push(movie.id);
    if (movie.tmdbId) likedTmdbIds.add(Number(movie.tmdbId));
    (movie.genre_ids || []).forEach((genreId) => {
      const numericGenreId = Number(genreId);
      genreCounts.set(numericGenreId, (genreCounts.get(numericGenreId) || 0) + 1);
    });
  });

  const likedGenres = Array.from(genreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({
      id,
      name: genreNameById.get(id) || `Genre ${id}`,
      count,
    }));

  if (likedMovies.length === 0 || likedGenres.length === 0) {
    return {
      movies: [],
      likedGenres: [],
      page: 1,
      totalPages: 1,
      totalResults: 0,
    };
  }

  const topGenreIds = likedGenres.map((genre) => genre.id).slice(0, 6);
  const withGenres = topGenreIds.join('|');
  const candidateByTmdbId = new Map();

  if (safePage === 1) {
    const dbMatches = await Movie.findRecommended({
      excludedIds,
      genreIds: Array.from(genreCounts.keys()),
      limit: safeLimit,
    });
    dbMatches.forEach((movie) => {
      if (!likedTmdbIds.has(Number(movie.tmdbId))) {
        candidateByTmdbId.set(Number(movie.tmdbId), movie);
      }
    });
  }

  let totalResults = candidateByTmdbId.size;
  let totalPages = 1;

  try {
    const startIndex = (safePage - 1) * safeLimit;
    let apiPage = Math.min(MAX_TMDB_DISCOVER_PAGE, Math.floor(startIndex / API_PAGE_SIZE) + 1);
    let skip = startIndex % API_PAGE_SIZE;
    let totalApiPages = apiPage;
    let fetchedPages = 0;
    const tmdbCollected = [];

    while (tmdbCollected.length < safeLimit && apiPage <= totalApiPages && apiPage <= MAX_TMDB_DISCOVER_PAGE && fetchedPages < 4) {
      const response = await fetchMoviePage({
        page: apiPage,
        sort: 'popularity',
        withGenres,
      });
      fetchedPages += 1;
      totalApiPages = Math.min(MAX_TMDB_DISCOVER_PAGE, Number(response.total_pages || apiPage));
      totalResults = Math.min(Number(response.total_results || 0), MAX_TMDB_DISCOVER_PAGE * API_PAGE_SIZE);
      totalPages = Math.max(1, Math.ceil(totalResults / safeLimit));

      let normalized = (response.results || [])
        .map(normalizeMovie)
        .filter((movie) => !likedTmdbIds.has(Number(movie.tmdbId)));

      if (skip > 0) {
        normalized = normalized.slice(skip);
        skip = 0;
      }

      tmdbCollected.push(...normalized.slice(0, safeLimit - tmdbCollected.length));
      apiPage += 1;
    }

    const enrichedTmdb = await attachMovieSocialData(tmdbCollected);
    enrichedTmdb.forEach((movie) => {
      const tmdbKey = Number(movie.tmdbId);
      if (!candidateByTmdbId.has(tmdbKey)) {
        candidateByTmdbId.set(tmdbKey, movie);
      }
    });
  } catch {
    // Keep PostgreSQL recommendations if TMDB is unreachable
  }

  const scored = Array.from(candidateByTmdbId.values())
    .map((movie) => {
      const matchedGenreIds = (movie.genre_ids || []).filter((id) => genreCounts.has(Number(id)));
      const genreScore = matchedGenreIds.reduce((sum, id) => sum + (genreCounts.get(Number(id)) || 0), 0);
      const matchedGenres = matchedGenreIds
        .map((id) => genreNameById.get(Number(id)))
        .filter(Boolean);

      return {
        ...movie,
        genreScore,
        matchedGenres,
      };
    })
    .sort((a, b) => (
      b.genreScore - a.genreScore
      || (b.likesCount || 0) - (a.likesCount || 0)
      || (b.popularity || 0) - (a.popularity || 0)
      || (b.vote_average || 0) - (a.vote_average || 0)
    ))
    .slice(0, safeLimit);

  return {
    movies: scored,
    likedGenres,
    page: safePage,
    totalPages,
    totalResults,
  };
}

export async function adminStats() {
  const [totalUsers, movieStats] = await Promise.all([
    User.countAll(),
    Movie.getStats(),
  ]);

  return {
    totalUsers,
    totalMovies: movieStats.totalMovies,
    totalLikes: movieStats.totalLikes,
  };
}
