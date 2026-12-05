import { query, withTransaction } from '../config/db.js';

const UPDATABLE_COLUMNS = {
  title: 'title',
  poster_path: 'poster_path',
  backdrop_path: 'backdrop_path',
  overview: 'overview',
  genre_ids: 'genre_ids',
  vote_average: 'vote_average',
  likesCount: 'likes_count',
  release_date: 'release_date',
  original_language: 'original_language',
  popularity: 'popularity',
};

export function formatMovie(row, likedBy = []) {
  if (!row) return null;

  return {
    id: row.id,
    tmdbId: row.tmdb_id,
    title: row.title,
    poster_path: row.poster_path || '',
    backdrop_path: row.backdrop_path || '',
    overview: row.overview || '',
    genre_ids: Array.isArray(row.genre_ids) ? row.genre_ids : [],
    vote_average: Number(row.vote_average) || 0,
    likesCount: Number(row.likes_count) || 0,
    release_date: row.release_date || '',
    original_language: row.original_language || 'en',
    popularity: Number(row.popularity) || 0,
    likedBy,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const MOVIE_COLUMNS = `
  id, tmdb_id, title, poster_path, backdrop_path, overview,
  genre_ids, vote_average, likes_count, release_date,
  original_language, popularity, created_at, updated_at
`;

async function fetchLikesByMovieIds(movieIds, { includeUserDetails = false, db = { query } } = {}) {
  if (!movieIds.length) {
    return new Map();
  }

  const sql = includeUserDetails
    ? `SELECT ml.movie_id, ml.user_id, ml.user_email, u.username, u.email, u.role
       FROM movie_likes ml
       JOIN users u ON u.id = ml.user_id
       WHERE ml.movie_id = ANY($1::uuid[])
       ORDER BY ml.created_at ASC`
    : `SELECT movie_id, user_id
       FROM movie_likes
       WHERE movie_id = ANY($1::uuid[])
       ORDER BY created_at ASC`;

  const result = await db.query(sql, [movieIds]);
  const map = new Map();

  result.rows.forEach((row) => {
    const list = map.get(row.movie_id) || [];
    if (includeUserDetails) {
      list.push({
        userId: row.user_id,
        userEmail: row.user_email,
        user: {
          id: row.user_id,
          username: row.username,
          email: row.email,
          role: row.role,
        },
      });
    } else {
      list.push({ userId: row.user_id });
    }
    map.set(row.movie_id, list);
  });

  return map;
}

const Movie = {
  async findById(id, { includeLikes = false, includeUserDetails = false } = {}) {
    const result = await query(
      `SELECT ${MOVIE_COLUMNS} FROM movies WHERE id = $1`,
      [id],
    );

    const row = result.rows[0];
    if (!row) return null;

    if (!includeLikes) {
      return formatMovie(row);
    }

    const likesMap = await fetchLikesByMovieIds([row.id], { includeUserDetails });
    return formatMovie(row, likesMap.get(row.id) || []);
  },

  async findByTmdbId(tmdbId, { includeLikes = false } = {}) {
    const result = await query(
      `SELECT ${MOVIE_COLUMNS} FROM movies WHERE tmdb_id = $1`,
      [Number(tmdbId)],
    );

    const row = result.rows[0];
    if (!row) return null;

    if (!includeLikes) {
      return formatMovie(row);
    }

    const likesMap = await fetchLikesByMovieIds([row.id]);
    return formatMovie(row, likesMap.get(row.id) || []);
  },

  async findByTmdbIds(tmdbIds, { includeLikes = true } = {}) {
    if (!tmdbIds.length) return [];

    const result = await query(
      `SELECT ${MOVIE_COLUMNS} FROM movies WHERE tmdb_id = ANY($1::int[])`,
      [tmdbIds.map(Number)],
    );

    if (!includeLikes || !result.rows.length) {
      return result.rows.map((row) => formatMovie(row));
    }

    const likesMap = await fetchLikesByMovieIds(result.rows.map((row) => row.id));
    return result.rows.map((row) => formatMovie(row, likesMap.get(row.id) || []));
  },

  async upsert(movieData, client = null) {
    const db = client || { query };
    const result = await db.query(
      `INSERT INTO movies (
        tmdb_id, title, poster_path, backdrop_path, overview,
        genre_ids, vote_average, likes_count, release_date,
        original_language, popularity
      )
      VALUES ($1, $2, $3, $4, $5, $6::int[], $7, 0, $8, $9, $10)
      ON CONFLICT (tmdb_id) DO UPDATE SET
        title = EXCLUDED.title,
        poster_path = EXCLUDED.poster_path,
        backdrop_path = EXCLUDED.backdrop_path,
        overview = EXCLUDED.overview,
        genre_ids = EXCLUDED.genre_ids,
        vote_average = EXCLUDED.vote_average,
        release_date = EXCLUDED.release_date,
        original_language = EXCLUDED.original_language,
        popularity = EXCLUDED.popularity
      RETURNING ${MOVIE_COLUMNS}`,
      [
        Number(movieData.tmdbId),
        movieData.title,
        movieData.poster_path || '',
        movieData.backdrop_path || '',
        movieData.overview || '',
        Array.isArray(movieData.genre_ids) ? movieData.genre_ids.map(Number) : [],
        Number(movieData.vote_average) || 0,
        movieData.release_date || '',
        movieData.original_language || 'en',
        Number(movieData.popularity) || 0,
      ],
    );

    return formatMovie(result.rows[0]);
  },

  async getLikedByUserId(userId) {
    const result = await query(
      `SELECT m.id, m.tmdb_id, m.title, m.poster_path, m.backdrop_path, m.overview,
              m.genre_ids, m.vote_average, m.likes_count, m.release_date,
              m.original_language, m.popularity, m.created_at, m.updated_at
       FROM movies m
       JOIN movie_likes ml ON ml.movie_id = m.id
       WHERE ml.user_id = $1
       ORDER BY ml.created_at DESC`,
      [userId],
    );

    return result.rows.map((row) => formatMovie(row));
  },

  async findRecommended({ excludedIds = [], genreIds = [], limit = 12 }) {
    const params = [excludedIds];
    let whereClause = 'NOT (id = ANY($1::uuid[]))';

    if (genreIds.length > 0) {
      params.push(genreIds.map(Number));
      whereClause += ` AND genre_ids && $${params.length}::int[]`;
    }

    params.push(limit);
    const result = await query(
      `SELECT ${MOVIE_COLUMNS}
       FROM movies
       WHERE ${whereClause}
       ORDER BY likes_count DESC, vote_average DESC, popularity DESC, created_at DESC
       LIMIT $${params.length}`,
      params,
    );

    return result.rows.map((row) => formatMovie(row));
  },

  async listAdminPaginated({ page = 1, limit = 20 }) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
    const offset = (safePage - 1) * safeLimit;

    const [moviesResult, countResult] = await Promise.all([
      query(
        `SELECT ${MOVIE_COLUMNS}
         FROM movies
         ORDER BY created_at DESC
         LIMIT $1 OFFSET $2`,
        [safeLimit, offset],
      ),
      query('SELECT COUNT(*)::int AS total FROM movies'),
    ]);

    const movieIds = moviesResult.rows.map((row) => row.id);
    const likesMap = await fetchLikesByMovieIds(movieIds, { includeUserDetails: true });
    const total = countResult.rows[0]?.total || 0;

    return {
      movies: moviesResult.rows.map((row) => formatMovie(row, likesMap.get(row.id) || [])),
      page: safePage,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      total,
    };
  },

  async updateById(id, updates) {
    const assignments = [];
    const values = [id];

    Object.entries(updates).forEach(([key, value]) => {
      const column = UPDATABLE_COLUMNS[key];
      if (!column || value === undefined) return;
      values.push(value);
      assignments.push(`${column} = $${values.length}`);
    });

    if (assignments.length === 0) {
      return { movie: await Movie.findById(id, { includeLikes: true, includeUserDetails: true }) };
    }

    return withTransaction(async (client) => {
      const updatedResult = await client.query(
        `UPDATE movies
         SET ${assignments.join(', ')}
         WHERE id = $1
         RETURNING ${MOVIE_COLUMNS}`,
        values,
      );

      const updatedRow = updatedResult.rows[0];
      if (!updatedRow) {
        return { notFound: true };
      }

      if (updatedRow.likes_count <= 0) {
        await client.query('DELETE FROM movies WHERE id = $1', [id]);
        return { deletedMovieId: id };
      }

      const likesMap = await fetchLikesByMovieIds([id], { includeUserDetails: true, db: client });
      return { movie: formatMovie(updatedRow, likesMap.get(id) || []) };
    });
  },

  async deleteById(id) {
    const result = await query(
      'DELETE FROM movies WHERE id = $1 RETURNING id',
      [id],
    );

    return Boolean(result.rowCount);
  },

  async deleteZeroLikeMovies() {
    const result = await query('DELETE FROM movies WHERE likes_count <= 0');
    return result.rowCount || 0;
  },

  async getStats() {
    const result = await query(
      `SELECT COUNT(*)::int AS total_movies,
              COALESCE(SUM(likes_count), 0)::int AS total_likes
       FROM movies`,
    );

    return {
      totalMovies: result.rows[0]?.total_movies || 0,
      totalLikes: result.rows[0]?.total_likes || 0,
    };
  },
};

export default Movie;
