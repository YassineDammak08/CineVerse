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
    _id: 'demo-admin',
    username: 'Admin',
    email: 'admin@cineverse.local',
    role: 'admin',
    likedMovieIds: [],
  },
];

function tokenFor(user) {
  return Buffer.from(user._id).toString('base64url');
}

function publicUser(user) {
  return {
    id: user._id,
    _id: user._id,
    username: user.username,
    email: user.email,
    role: user.role,
  };
}

function normalizeMovie(movie) {
  const tmdbId = movie.tmdbId || movie.id;
  const stored = movieStore.get(String(tmdbId));

  return {
    _id: stored?._id || `tmdb-${tmdbId}`,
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

async function fetchMoviePage({ page, search, sort }) {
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
    return users.find((user) => user._id === id) || null;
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
    database: 'demo-memory',
    source: 'tmdb',
    message: 'Running with TMDB API data because MongoDB is unavailable.',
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
    _id: `demo-user-${Date.now()}`,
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
    if (storedMovies().length < 20) {
      await fetchMovies({ page: 1, limit: 40, sort: 'popularity' });
    }

    const likedGenres = new Set(
      profileFor(req.demoUser).likedMovies.flatMap((movie) => movie.genre_ids || []),
    );

    const recommended = storedMovies()
      .filter((movie) => !req.demoUser.likedMovieIds.includes(movie._id))
      .sort((a, b) => {
        const genreScore = Number((b.genre_ids || []).some((id) => likedGenres.has(id)))
          - Number((a.genre_ids || []).some((id) => likedGenres.has(id)));
        return genreScore || b.popularity - a.popularity || b.vote_average - a.vote_average;
      })
      .slice(0, 12);

    res.json({ movies: recommended });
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
    const isLiked = req.demoUser.likedMovieIds.includes(movie._id);

    if (isLiked) {
      req.demoUser.likedMovieIds = req.demoUser.likedMovieIds.filter((id) => id !== movie._id);
      movie.likesCount = Math.max(0, movie.likesCount - 1);
    } else {
      req.demoUser.likedMovieIds.push(movie._id);
      movie.likesCount += 1;
    }

    rememberMovies([movie]);
    res.json({ liked: !isLiked, movie });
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
        totalReviews: 0,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/admin/database-info', requireDemoUser, requireDemoAdmin, (req, res) => {
  res.json({
    database: {
      name: 'demo-memory-tmdb',
      collections: ['users', 'tmdbMovies'],
      counts: { users: users.length, movies: storedMovies().length, reviews: 0 },
    },
  });
});

router.get('/admin/users', requireDemoUser, requireDemoAdmin, (req, res) => {
  res.json({ users: users.map(publicUser) });
});

router.get('/admin/users/:id', requireDemoUser, requireDemoAdmin, (req, res) => {
  const user = users.find((item) => item._id === req.params.id);
  if (!user) {
    res.status(404).json({ message: 'User not found' });
    return;
  }

  res.json({ user: publicUser(user), likedMovies: profileFor(user).likedMovies, reviews: [] });
});

router.delete('/admin/users/:id', requireDemoUser, requireDemoAdmin, (req, res) => {
  const index = users.findIndex((item) => item._id === req.params.id);
  if (index === -1) {
    res.status(404).json({ message: 'User not found' });
    return;
  }

  if (users[index]._id === req.demoUser._id) {
    res.status(400).json({ message: 'You cannot delete your own admin account' });
    return;
  }

  users.splice(index, 1);
  res.json({ message: 'User deleted' });
});

router.delete('/admin/reviews/:id', requireDemoUser, requireDemoAdmin, (req, res) => {
  res.json({ message: 'Review deleted' });
});

router.get('/admin/movies', requireDemoUser, requireDemoAdmin, async (req, res, next) => {
  try {
    if (storedMovies().length === 0) {
      await fetchMovies({ page: 1, limit: 40, sort: 'popularity' });
    }

    const movies = storedMovies();
    res.json({ movies: movies.slice(0, 100), page: 1, totalPages: 1, total: movies.length });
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
      user.likedMovieIds = user.likedMovieIds.filter((id) => id !== movie._id);
    });
    res.json({ message: 'Movie removed from local demo cache' });
  } catch (error) {
    next(error);
  }
});

export default router;
