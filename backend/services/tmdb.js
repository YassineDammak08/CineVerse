const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const responseCache = new Map();
const pendingRequests = new Map();

function cacheKey(path, params) {
  return `${path}?${new URLSearchParams(params).toString()}`;
}

async function cachedRequest(key, loader, ttl = 5 * 60 * 1000) {
  const cached = responseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  if (pendingRequests.has(key)) {
    return pendingRequests.get(key);
  }

  const pending = loader()
    .then((value) => {
      responseCache.set(key, { value, expiresAt: Date.now() + ttl });
      pendingRequests.delete(key);
      return value;
    })
    .catch((error) => {
      pendingRequests.delete(key);
      throw error;
    });

  pendingRequests.set(key, pending);
  return pending;
}

async function tmdbFetch(path, params = {}) {
  if (!process.env.TMDB_API_KEY) {
    throw new Error('TMDB_API_KEY is missing');
  }

  const url = new URL(`${TMDB_BASE_URL}${path}`);
  url.searchParams.set('api_key', process.env.TMDB_API_KEY);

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

export function normalizeMovie(movie) {
  return {
    tmdbId: movie.id,
    title: movie.title || movie.name || 'Untitled',
    poster_path: movie.poster_path || '',
    backdrop_path: movie.backdrop_path || '',
    overview: movie.overview || '',
    genre_ids: Array.isArray(movie.genre_ids) ? movie.genre_ids : [],
    vote_average: Number(movie.vote_average) || 0,
    release_date: movie.release_date || '',
    original_language: movie.original_language || 'en',
    popularity: Number(movie.popularity) || 0,
  };
}

export async function getGenreCatalog() {
  return cachedRequest(
    'genres',
    async () => {
      const data = await tmdbFetch('/genre/movie/list', { language: 'en-US' });
      return data.genres || [];
    },
    24 * 60 * 60 * 1000,
  );
}

export async function fetchMoviePage({ page = 1, search = '', sort = 'popularity' }) {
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

export async function fetchMovieDetails(tmdbId) {
  return tmdbFetch(`/movie/${tmdbId}`, { language: 'en-US' });
}

export function movieCacheKey(path, params) {
  return cacheKey(path, params);
}