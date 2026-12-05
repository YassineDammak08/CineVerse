import { Router } from 'express';

const router = Router();
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = process.env.TMDB_API_KEY || '';
const TMDB_PAGE_SIZE = 20;
const MAX_TMDB_PAGE = 500;
const MAX_PAGE_SIZE = 2000;

const fallbackGenres = [
  { id: 28, name: 'Action' },
  { id: 12, name: 'Adventure' },
  { id: 16, name: 'Animation' },
  { id: 35, name: 'Comedy' },
  { id: 18, name: 'Drama' },
  { id: 878, name: 'Science Fiction' },
  { id: 53, name: 'Thriller' },
];

let cachedGenres = fallbackGenres;
const movieStore = new Map();

const users = [
  {
    id: 'demo-admin',
    username: 'Admin',
    email: 'admin@cineverse.local',
    role: 'admin',
    likedMovieIds: [],
  },
];

function tokenFor(user) {
  return Buffer.from(user.id).toString('base64url');
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
  };
}

function likedByForMovie(movie) {
  return users
    .filter((user) => user.likedMovieIds.includes(movie.id))
    .map((user) => ({
      userId: user.id,
      userEmail: user.email,
      user: publicUser(user),
    }));
}

function normalizeMovie(movie) {
  const tmdbId = movie.tmdbId || movie.id;
  const stored = movieStore.get(String(tmdbId));
  const id = stored?.id || `tmdb-${tmdbId}`;

  return {
    id,
    tmdbId,
    title: movie.title || movie.name || 'Untitled',
    poster_path: movie.poster_path || '',
    backdrop_path: movie.backdrop_path || '',
    overview: movie.overview || '',
    genre_ids: Array.isArray(movie.genre_ids) ? movie.genre_ids : [],
    vote_average: Number(movie.vote_average) || 0,
    release_date: movie.release_date || '',
    original_language: movie.original_language || 'en',
    popularity: Number(movie.popularity) || 0,
    likesCount: stored?.likesCount || 0,
    likedBy: stored ? likedByForMovie(stored) : [],
  };
}

function rememberMovies(movies) {
  movies.forEach((movie) => {
    movieStore.set(String(movie.tmdbId), movie);
  });
}

function storedMovies() {
  return Array.from(movieStore.values());
}

async function tmdbFetch(path, params = {}) {
  if (!TMDB_API_KEY) {
    throw new Error('TMDB_API_KEY is missing');
  }
  const url = new URL(`${TMDB_BASE_URL}${path}`);
  url.searchParams.set('api_key', TMDB_API_KEY);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  });

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`TMDB request failed with status ${response.status}`);
  }

  return response.json();
}

async function loadGenres() {
  try {
    const data = await tmdbFetch('/genre/movie/list', { language: 'en-US' });
    cachedGenres = Array.isArray(data.genres) && data.genres.length ? data.genres : fallbackGenres;
  } catch {
    cachedGenres = fallbackGenres;
  }

  return cachedGenres;
}

async function fetchMoviePage({ page, search, sort, withGenres = '' }) {
  if (search) {
    return tmdbFetch('/search/movie', {
      language: 'en-US',
      page,
      query: search,
      include_adult: 'false',
    });
  }

  const sortMap = {
    popularity: 'popularity.desc',
    rating: 'vote_average.desc',
    year: 'primary_release_date.desc',
  };

  return tmdbFetch('/discover/movie', {
    language: 'en-US',
    page,
    include_adult: 'false',
    include_video: 'false',
    sort_by: sortMap[sort] || sortMap.popularity,
    ...(withGenres ? { with_genres: withGenres } : {}),
  });
}

async function fetchMovies({ page = 1, limit = 20, search = '', genre = 'All', sort = 'popularity' }) {
  const genres = await loadGenres();
  const requestedLimit = Math.max(1, Math.min(MAX_PAGE_SIZE, Number(limit) || 20));
  const normalizedPage = Math.max(1, Number(page) || 1);
  const startIndex = (normalizedPage - 1) * requestedLimit;
  const firstTmdbPage = Math.min(MAX_TMDB_PAGE, Math.floor(startIndex / TMDB_PAGE_SIZE) + 1);
  const firstTmdbOffset = startIndex % TMDB_PAGE_SIZE;
  const matchedGenre = genre && genre !== 'All'
    ? genres.find((item) => item.name === genre)
    : null;

  let tmdbPage = firstTmdbPage;
  let skip = firstTmdbOffset;
  let totalTmdbPages = firstTmdbPage;
  let totalResults = 0;
  const collected = [];

  while (collected.length < requestedLimit && tmdbPage <= totalTmdbPages && tmdbPage <= MAX_TMDB_PAGE) {
    const data = await fetchMoviePage({ page: tmdbPage, search, sort });
    totalTmdbPages = Math.min(MAX_TMDB_PAGE, Number(data.total_pages || tmdbPage));
    totalResults = Math.min(Number(data.total_results || 0), MAX_TMDB_PAGE * TMDB_PAGE_SIZE);

    let normalized = (data.results || []).map(normalizeMovie);
    if (matchedGenre) {
      normalized = normalized.filter((movie) => movie.genre_ids.includes(matchedGenre.id));
    }

    if (skip > 0) {
      normalized = normalized.slice(skip);
      skip = 0;
    }

    collected.push(...normalized.slice(0, requestedLimit - collected.length));
    tmdbPage += 1;
  }

  rememberMovies(collected);

  return {
    movies: collected,
    genres,
    page: normalizedPage,
    totalPages: Math.max(1, Math.ceil(totalResults / requestedLimit)),
    totalResults,
  };
}

async function findMovie(identifier) {
  const cleanId = String(identifier).replace(/^tmdb-/, '');
  const stored = movieStore.get(cleanId);
  if (stored) return stored;

  const data = await tmdbFetch(`/movie/${cleanId}`, { language: 'en-US' });
  const movie = normalizeMovie({
    ...data,
    genre_ids: Array.isArray(data.genres) ? data.genres.map((genre) => genre.id) : data.genre_ids,
  });

  rememberMovies([movie]);
  return movie;
}

function getUserFromRequest(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';

  try {
    const id = Buffer.from(token, 'base64url').toString('utf8');
    return users.find((user) => user.id === id) || null;
  } catch {
    return null;
  }
}

function requireDemoUser(req, res, next) {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ message: 'Authentication required' });
    return;
  }

  req.demoUser = user;
  next();
}

function requireDemoAdmin(req, res, next) {
  if (req.demoUser?.role !== 'admin') {
    res.status(403).json({ message: 'Insufficient permissions' });
    return;
  }

  next();
}

function profileFor(user) {
  const likedMovies = user.likedMovieIds
    .map((id) => movieStore.get(String(id).replace(/^tmdb-/, '')))
    .filter(Boolean);

  return {
    ...publicUser(user),
    likedMovies,
  };
}

router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    engine: 'demo-memory',
    database: 'demo-memory',
    source: 'tmdb',
    message: 'Running with TMDB API data because PostgreSQL is unavailable.',
    timestamp: new Date().toISOString(),
  });
});

router.post('/auth/register', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();

  if (!username || !email) {
    res.status(400).json({ message: 'Username and email are required' });
    return;
  }

  if (users.some((user) => user.email === email)) {
    res.status(409).json({ message: 'Email already registered' });
    return;
  }

  const user = {
    id: `demo-user-${Date.now()}`,
    username,
    email,
    role: 'user',
    likedMovieIds: [],
  };

  users.push(user);
  res.status(201).json({ token: tokenFor(user), user: publicUser(user) });
});

router.post('/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const user = users.find((item) => item.email === email);

  if (!user) {
    res.status(401).json({ message: 'Demo user not found. Register first, or use admin@cineverse.local.' });
    return;
  }

  res.json({ token: tokenFor(user), user: publicUser(user) });
});

router.get('/auth/me', requireDemoUser, (req, res) => {
  res.json({ user: publicUser(req.demoUser) });
});

router.get('/users/profile', requireDemoUser, (req, res) => {
  res.json({ profile: profileFor(req.demoUser) });
});

router.get('/movies/recommended', requireDemoUser, async (req, res, next) => {
  try {
    const genres = await loadGenres();
    const genreNameById = new Map(genres.map((g) => [g.id, g.name]));
    const likedMovies = profileFor(req.demoUser).likedMovies;
    const genreCounts = new Map();
    const likedTmdbIds = new Set(likedMovies.map((m) => Number(m.tmdbId)));

    likedMovies.forEach((movie) => {
      (movie.genre_ids || []).forEach((id) => {
        genreCounts.set(Number(id), (genreCounts.get(Number(id)) || 0) + 1);
      });
    });

    const likedGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => ({ id, name: genreNameById.get(id) || `Genre ${id}`, count }));

    if (!likedGenres.length) {
      res.json({ movies: [], likedGenres: [], page: 1, totalPages: 1, totalResults: 0 });
      return;
    }

    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.max(1, Math.min(60, Number(req.query.limit || 20)));
    const withGenres = likedGenres.map((g) => g.id).slice(0, 6).join('|');
    const data = await fetchMoviePage({ page, sort: 'popularity', withGenres });
    const recommended = (data.results || [])
      .map(normalizeMovie)
      .filter((movie) => !likedTmdbIds.has(Number(movie.tmdbId)))
      .map((movie) => ({
        ...movie,
        matchedGenres: (movie.genre_ids || [])
          .filter((id) => genreCounts.has(Number(id)))
          .map((id) => genreNameById.get(Number(id)))
          .filter(Boolean),
      }))
      .slice(0, limit);

    rememberMovies(recommended);

    res.json({
      movies: recommended,
      likedGenres,
      page,
      totalPages: Math.min(MAX_TMDB_PAGE, Number(data.total_pages || 1)),
      totalResults: Number(data.total_results || recommended.length),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/movies', async (req, res, next) => {
  try {
    const data = await fetchMovies({
      page: req.query.page,
      limit: req.query.limit,
      search: String(req.query.search || ''),
      genre: String(req.query.genre || 'All'),
      sort: String(req.query.sort || 'popularity'),
    });

    res.json(data);
  } catch (error) {
    next(error);
  }
});

router.get('/movies/:id', async (req, res, next) => {
  try {
    const movie = await findMovie(req.params.id);
    res.json({ movie });
  } catch (error) {
    next(error);
  }
});

router.post('/movies/:id/like', requireDemoUser, async (req, res, next) => {
  try {
    const movie = await findMovie(req.params.id);
    const isLiked = req.demoUser.likedMovieIds.includes(movie.id);

    if (isLiked) {
      req.demoUser.likedMovieIds = req.demoUser.likedMovieIds.filter((id) => id !== movie.id);
      movie.likesCount = Math.max(0, movie.likesCount - 1);
    } else {
      req.demoUser.likedMovieIds.push(movie.id);
      movie.likesCount += 1;
    }

    rememberMovies([movie]);
    res.json({ liked: !isLiked, movie: { ...movie, likedBy: likedByForMovie(movie) } });
  } catch (error) {
    next(error);
  }
});

router.get('/admin/stats', requireDemoUser, requireDemoAdmin, async (req, res, next) => {
  try {
    if (storedMovies().length === 0) {
      await fetchMovies({ page: 1, limit: 40, sort: 'popularity' });
    }

    const movies = storedMovies();
    res.json({
      stats: {
        totalUsers: users.length,
        totalMovies: movies.length,
        totalLikes: movies.reduce((sum, movie) => sum + (movie.likesCount || 0), 0),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/admin/database-info', requireDemoUser, requireDemoAdmin, (req, res) => {
  res.json({
    database: {
      engine: 'Demo Memory',
      name: 'demo-memory-tmdb',
      tables: ['users', 'movies'],
      collections: ['users', 'movies'],
      counts: { users: users.length, movies: storedMovies().length },
    },
  });
});

router.get('/admin/users', requireDemoUser, requireDemoAdmin, (req, res) => {
  res.json({ users: users.map(publicUser) });
});

router.get('/admin/users/:id', requireDemoUser, requireDemoAdmin, (req, res) => {
  const user = users.find((item) => item.id === req.params.id);
  if (!user) {
    res.status(404).json({ message: 'User not found' });
    return;
  }

  res.json({ user: publicUser(user), likedMovies: profileFor(user).likedMovies });
});

router.delete('/admin/users/:id', requireDemoUser, requireDemoAdmin, (req, res) => {
  const index = users.findIndex((item) => item.id === req.params.id);
  if (index === -1) {
    res.status(404).json({ message: 'User not found' });
    return;
  }

  if (users[index].id === req.demoUser.id) {
    res.status(400).json({ message: 'You cannot delete your own admin account' });
    return;
  }

  const [deletedUser] = users.splice(index, 1);
  (deletedUser.likedMovieIds || []).forEach((movieId) => {
    for (const movie of movieStore.values()) {
      if (movie.id === movieId) {
        movie.likesCount = Math.max(0, (movie.likesCount || 0) - 1);
      }
    }
  });
  res.json({ message: 'User deleted' });
});

router.get('/admin/movies', requireDemoUser, requireDemoAdmin, async (req, res, next) => {
  try {
    const likedMovies = storedMovies()
      .filter((movie) => (movie.likesCount || 0) > 0)
      .map((movie) => ({ ...movie, likedBy: likedByForMovie(movie) }));

    res.json({ movies: likedMovies.slice(0, 100), page: 1, totalPages: 1, total: likedMovies.length });
  } catch (error) {
    next(error);
  }
});

router.put('/admin/movies/:id', requireDemoUser, requireDemoAdmin, async (req, res, next) => {
  try {
    const movie = await findMovie(req.params.id);
    Object.assign(movie, req.body);
    rememberMovies([movie]);
    res.json({ movie });
  } catch (error) {
    next(error);
  }
});

router.delete('/admin/movies/:id', requireDemoUser, requireDemoAdmin, async (req, res, next) => {
  try {
    const movie = await findMovie(req.params.id);
    movieStore.delete(String(movie.tmdbId));
    users.forEach((user) => {
      user.likedMovieIds = user.likedMovieIds.filter((id) => id !== movie.id);
    });
    res.json({ message: 'Movie removed from local demo cache' });
  } catch (error) {
    next(error);
  }
});

export default router;
