import { useEffect, useMemo, useRef, useState } from 'react';
import AuthPanel from './components/AuthPanel';
import AdminDashboard from './components/AdminDashboard';
import MovieCard from './components/MovieCard';
import SkeletonGrid from './components/SkeletonGrid';
import { apiRequest, setAuthToken } from './lib/api';

const STORAGE_KEY = 'movieSession';
const USER_MOVIES_LIMIT = 60;

function clampText(value, length) {
  if (!value) return '';
  return value.length > length ? `${value.slice(0, length).trim()}...` : value;
}

function getReleaseYear(dateString) {
  return dateString ? dateString.slice(0, 4) : 'N/A';
}

function getRatingInfo(score) {
  const rating = Number(score);
  if (!Number.isFinite(rating)) {
    return { label: 'Rating N/A', percent: 0 };
  }

  const percent = Math.max(0, Math.min(100, (rating / 10) * 100));
  return { label: `Rating ${rating.toFixed(1)}/10`, percent };
}

function buildGenreOptions(movies, genreCatalog) {
  const ids = new Set();
  movies.forEach((movie) => {
    (movie.genre_ids || []).slice(0, 3).forEach((id) => ids.add(id));
  });

  const options = ['All'];
  Array.from(ids).slice(0, 6).forEach((id) => {
    const genre = genreCatalog.find((item) => item.id === id);
    if (genre) options.push(genre.name);
  });

  return options;
}

export default function App() {
  const [movies, setMovies] = useState([]);
  const [genres, setGenres] = useState([]);
  const [activeGenre, setActiveGenre] = useState('All');
  const [sortMode, setSortMode] = useState('popularity');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [recommended, setRecommended] = useState([]);
  const [recommendedGenres, setRecommendedGenres] = useState([]);
  const [recommendedPage, setRecommendedPage] = useState(1);
  const [recommendedTotalPages, setRecommendedTotalPages] = useState(1);
  const [loadingRecommended, setLoadingRecommended] = useState(false);
  const [loadingMoreRecommended, setLoadingMoreRecommended] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authMessage, setAuthMessage] = useState('');
  const [adminStats, setAdminStats] = useState(null);
  const [adminDatabaseInfo, setAdminDatabaseInfo] = useState(null);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminMovies, setAdminMovies] = useState([]);
  const [adminMessage, setAdminMessage] = useState('');
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [selectedAdminUser, setSelectedAdminUser] = useState(null);
  const [selectedAdminUserDetails, setSelectedAdminUserDetails] = useState(null);

  const sentinelRef = useRef(null);
  const moviesSectionRef = useRef(null);
  const loadingMoviesRef = useRef(false);
  const currentCriteriaRef = useRef({ searchQuery: '', activeGenre: 'All', sortMode: 'popularity' });

  const genreOptions = useMemo(() => buildGenreOptions(movies, genres), [genres, movies]);
  const likedMovieIds = useMemo(() => new Set((profile?.likedMovies || []).flatMap((movie) => [movie.id, movie.tmdbId].filter(Boolean))), [profile]);
  const isAdmin = (profile?.role || session?.user?.role) === 'admin';
  const featuredMovie = recommended[0] || movies[0] || null;

  useEffect(() => {
    if (session?.token) {
      setAuthToken(session.token);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } else {
      setAuthToken(null);
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [session]);

  useEffect(() => {
    if (!session?.token) {
      window.location.hash = '#auth';
    }
  }, []);

  useEffect(() => {
    currentCriteriaRef.current = { searchQuery, activeGenre, sortMode };
  }, [searchQuery, activeGenre, sortMode]);

  useEffect(() => {
    let cancelled = false;

    async function loadSessionData() {
      if (!session?.token) {
        setProfile(null);
        setRecommended([]);
        setRecommendedGenres([]);
        setRecommendedPage(1);
        setRecommendedTotalPages(1);
        setAdminStats(null);
        setAdminDatabaseInfo(null);
        setAdminUsers([]);
        setAdminMovies([]);
        setSelectedAdminUser(null);
        setSelectedAdminUserDetails(null);
        return;
      }

      try {
        const profileResponse = await apiRequest('/api/users/profile');
        if (cancelled) return;
        setProfile(profileResponse.profile);

        if (profileResponse.profile?.role === 'admin') {
          const [statsResponse, databaseResponse, usersResponse, adminMoviesResponse] = await Promise.all([
            apiRequest('/api/admin/stats'),
            apiRequest('/api/admin/database-info'),
            apiRequest('/api/admin/users'),
            apiRequest('/api/admin/movies?page=1&limit=20'),
          ]);

          if (cancelled) return;
          setAdminStats(statsResponse.stats || null);
          setAdminDatabaseInfo(databaseResponse.database || null);
          setAdminUsers(usersResponse.users || []);
          setAdminMovies(adminMoviesResponse.movies || []);
          setSelectedAdminUser(null);
          setSelectedAdminUserDetails(null);
          setRecommended([]);
          setRecommendedGenres([]);
          setRecommendedPage(1);
          setRecommendedTotalPages(1);
          return;
        }

        const recommendations = await apiRequest('/api/movies/recommended?page=1&limit=20');
        if (!cancelled) {
          setRecommended(recommendations.movies || []);
          setRecommendedGenres(recommendations.likedGenres || []);
          setRecommendedPage(recommendations.page || 1);
          setRecommendedTotalPages(recommendations.totalPages || 1);
        }
      } catch {
        if (!cancelled) {
          setSession(null);
          setProfile(null);
          setRecommended([]);
          setRecommendedGenres([]);
          setRecommendedPage(1);
          setRecommendedTotalPages(1);
          setAdminDatabaseInfo(null);
          setAdminUsers([]);
          setAdminMovies([]);
          setSelectedAdminUser(null);
          setSelectedAdminUserDetails(null);
        }
      }
    }

    loadSessionData();

    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    let cancelled = false;

    if (!session?.token) {
      setLoading(false);
      setLoadingMore(false);
      setMovies([]);
      setGenres([]);
      setPage(1);
      setTotalPages(1);
      setError('');
      return () => {
        cancelled = true;
      };
    }

    async function loadMovies(nextPage = 1, append = false) {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setMovies([]);
      }

      setError('');
      loadingMoviesRef.current = true;

      try {
        const params = new URLSearchParams({
          page: String(nextPage),
          sort: sortMode,
          genre: activeGenre,
          limit: String(USER_MOVIES_LIMIT),
        });

        if (searchQuery) {
          params.set('search', searchQuery);
        }

        const response = await apiRequest(`/api/movies?${params.toString()}`);
        if (cancelled) return;

        setGenres(response.genres || []);
        setMovies((current) => (append ? [...current, ...(response.movies || [])] : response.movies || []));
        setPage(response.page || nextPage);
        setTotalPages(response.totalPages || 1);
      } catch (requestError) {
        if (!cancelled) {
          setError(requestError.message || 'Unable to load movies right now.');
          if (!append) {
            setMovies([]);
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingMore(false);
          loadingMoviesRef.current = false;
        }
      }
    }

    loadMovies(1, false);

    return () => {
      cancelled = true;
    };
  }, [activeGenre, searchQuery, sortMode, session, isAdmin]);

  useEffect(() => {
    if (!session?.token) return undefined;

    const sentinel = sentinelRef.current;
    if (!sentinel || !('IntersectionObserver' in window)) return undefined;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting || loadingMoviesRef.current || page >= totalPages) return;

        const nextPage = page + 1;
        const { searchQuery: currentSearch, activeGenre: currentGenre, sortMode: currentSort } = currentCriteriaRef.current;
        const params = new URLSearchParams({
          page: String(nextPage),
          sort: currentSort,
          genre: currentGenre,
          limit: String(USER_MOVIES_LIMIT),
        });

        if (currentSearch) {
          params.set('search', currentSearch);
        }

        loadingMoviesRef.current = true;
        setLoadingMore(true);

        apiRequest(`/api/movies?${params.toString()}`)
          .then((response) => {
            setMovies((current) => [...current, ...(response.movies || [])]);
            setPage(response.page || nextPage);
            setTotalPages(response.totalPages || 1);
          })
          .catch((requestError) => {
            setError(requestError.message || 'Unable to load additional movies right now.');
          })
          .finally(() => {
            setLoadingMore(false);
            loadingMoviesRef.current = false;
          });
      });
    }, { root: null, rootMargin: '600px', threshold: 0.1 });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [page, totalPages, session, isAdmin]);

  const resultsLabel = `${movies.length} movies loaded`;

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setActiveGenre('All');
    setSearchQuery(searchInput.trim());
    moviesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleRefresh = () => {
    setSearchInput('');
    setSearchQuery('');
    setActiveGenre('All');
    setSortMode('popularity');
    setPage(1);
    setTotalPages(1);
    setError('');
    setAdminMessage('');
  };

  const handleGoHome = (event) => {
    event.preventDefault();
    handleRefresh();
    setSelectedMovie(null);
    window.location.hash = '#hero';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    setSession(null);
    setProfile(null);
    setRecommended([]);
    setRecommendedGenres([]);
    setRecommendedPage(1);
    setRecommendedTotalPages(1);
    setAdminStats(null);
    setAdminDatabaseInfo(null);
    setAdminUsers([]);
    setAdminMovies([]);
    setAdminMessage('');
    setSelectedAdminUser(null);
    setSelectedAdminUserDetails(null);
    setAuthMessage('');
    setSelectedMovie(null);
  };

  const refreshRecommendations = async (nextPage = 1, append = false) => {
    if (!session?.token || isAdmin) return;

    if (append) {
      setLoadingMoreRecommended(true);
    } else {
      setLoadingRecommended(true);
    }

    try {
      const response = await apiRequest(`/api/movies/recommended?page=${nextPage}&limit=20`);
      const incoming = response.movies || [];

      setRecommendedGenres(response.likedGenres || []);
      setRecommendedPage(response.page || nextPage);
      setRecommendedTotalPages(response.totalPages || 1);
      setRecommended((current) => {
        if (!append) return incoming;
        const seen = new Set(current.map((item) => item.tmdbId || item.id));
        return [...current, ...incoming.filter((item) => !seen.has(item.tmdbId || item.id))];
      });
    } catch {
      if (!append) {
        setRecommended([]);
        setRecommendedGenres([]);
      }
    } finally {
      setLoadingRecommended(false);
      setLoadingMoreRecommended(false);
    }
  };

  const handleAuthSubmit = async ({ mode, username, email, password }) => {
    setAuthMessage('');

    try {
      const response = mode === 'register'
        ? await apiRequest('/api/auth/register', {
          method: 'POST',
          token: false,
          body: { username, email, password },
        })
        : await apiRequest('/api/auth/login', {
          method: 'POST',
          token: false,
          body: { email, password },
        });

      const nextSession = { token: response.token, user: response.user };
      setSession(nextSession);
      setAuthMessage(mode === 'register' ? 'Account created successfully.' : 'Welcome back.');
      setAuthMode('login');
    } catch (requestError) {
      setAuthMessage(requestError.message || 'Authentication failed.');
    }
  };

  const handleLikeMovie = async (movie) => {
    if (!session?.token) {
      setAuthMode('login');
      setAuthMessage('Sign in to like movies and unlock recommendations.');
      return;
    }

    try {
      const originalMovieId = String(movie.id || '');
      const originalTmdbId = String(movie.tmdbId || '');
      const likeTarget = movie.tmdbId || movie.id;
      const response = await apiRequest(`/api/movies/${likeTarget}/like`, {
        method: 'POST',
      });

      const updatedMovie = response.movie;
      const movieId = String(updatedMovie.id || '');
      const tmdbId = String(updatedMovie.tmdbId || '');
      const matchesMovie = (item) => {
        const itemId = String(item.id || '');
        const itemTmdbId = String(item.tmdbId || '');

        return (movieId && itemId === movieId)
          || (originalMovieId && itemId === originalMovieId)
          || (tmdbId && itemTmdbId === tmdbId)
          || (originalTmdbId && itemTmdbId === originalTmdbId);
      };

      setMovies((current) => current.map((item) => (matchesMovie(item) ? { ...item, ...updatedMovie } : item)));
      setRecommended((current) => current.map((item) => (matchesMovie(item) ? { ...item, ...updatedMovie } : item)));
      setProfile((currentProfile) => {
        if (!currentProfile) return currentProfile;
        const likedMovies = currentProfile.likedMovies || [];

        return {
          ...currentProfile,
          likedMovies: response.liked
            ? [...likedMovies.filter((item) => !matchesMovie(item)), updatedMovie]
            : likedMovies.filter((item) => !matchesMovie(item)),
        };
      });

      refreshRecommendations(1, false);
    } catch (requestError) {
      setError(requestError.message || 'Unable to update like state.');
    }
  };

  const handleAdminRefresh = async () => {
    if (!session?.token || !isAdmin) return;

    try {
      const [statsResponse, databaseResponse, usersResponse, moviesResponse] = await Promise.all([
        apiRequest('/api/admin/stats'),
        apiRequest('/api/admin/database-info'),
        apiRequest('/api/admin/users'),
        apiRequest('/api/admin/movies?page=1&limit=20'),
      ]);

      setAdminStats(statsResponse.stats || null);
      setAdminDatabaseInfo(databaseResponse.database || null);
      setAdminUsers(usersResponse.users || []);
      setAdminMovies(moviesResponse.movies || []);
      setAdminMessage('Admin data refreshed.');

      if (selectedAdminUser?.id) {
        const details = await apiRequest(`/api/admin/users/${selectedAdminUser.id}`);
        setSelectedAdminUserDetails(details);
      }
    } catch (requestError) {
      setAdminMessage(requestError.message || 'Unable to refresh admin data.');
    }
  };

  const handleSelectAdminUser = async (user) => {
    setSelectedAdminUser(user);
    setAdminMessage('');

    try {
      const details = await apiRequest(`/api/admin/users/${user.id}`);
      setSelectedAdminUserDetails(details);
    } catch (requestError) {
      setSelectedAdminUserDetails(null);
      setAdminMessage(requestError.message || 'Unable to load user details.');
    }
  };

  const handleDeleteAdminUser = async (userId) => {
    if (!userId) {
      setAdminMessage('Unable to delete user: missing user id.');
      return;
    }

    try {
      await apiRequest(`/api/admin/users/${userId}`, { method: 'DELETE' });
      setAdminUsers((current) => current.filter((user) => user.id !== userId));
      setSelectedAdminUser(null);
      setSelectedAdminUserDetails(null);
      setAdminMessage('User deleted and movie likes updated.');
      await handleAdminRefresh();
    } catch (requestError) {
      setAdminMessage(requestError.message || 'Unable to delete user.');
    }
  };

  const handleDeleteMovie = async (movieId) => {
    try {
      await apiRequest(`/api/admin/movies/${movieId}`, { method: 'DELETE' });
      setAdminMovies((current) => current.filter((movie) => movie.id !== movieId));
      setMovies((current) => current.filter((movie) => movie.id !== movieId));
      setRecommended((current) => current.filter((movie) => movie.id !== movieId));
      setAdminMessage('Movie deleted.');
    } catch (requestError) {
      setAdminMessage(requestError.message || 'Unable to delete movie.');
    }
  };

  const handleSaveMovie = async (movieId, draft) => {
    try {
      const response = await apiRequest(`/api/admin/movies/${movieId}`, {
        method: 'PUT',
        body: draft,
      });

      if (response.deletedMovieId) {
        const deletedId = String(response.deletedMovieId);
        setAdminMovies((current) => current.filter((movie) => String(movie.id) !== deletedId));
        setMovies((current) => current.filter((movie) => String(movie.id) !== deletedId));
        setRecommended((current) => current.filter((movie) => String(movie.id) !== deletedId));
        setSelectedMovie(null);
        setAdminMessage(response.message || 'Movie deleted because likes reached zero.');
        return;
      }

      const updatedMovie = response.movie;
      setAdminMovies((current) => current.map((movie) => (movie.id === movieId ? updatedMovie : movie)));
      setMovies((current) => current.map((movie) => (movie.id === movieId ? updatedMovie : movie)));
      setRecommended((current) => current.map((movie) => (movie.id === movieId ? updatedMovie : movie)));
      setSelectedMovie(null);
      setAdminMessage('Movie updated.');
    } catch (requestError) {
      setAdminMessage(requestError.message || 'Unable to update movie.');
    }
  };

  return (
    <>
      <header className="navbar">
        <a className="navbar-logo" href="#hero" onClick={handleGoHome}>
          <img src="/logo1.png" alt="CineVerse logo" className="navbar-logo-img" />
          Cine<span>Verse</span>
        </a>
        <form className="navbar-search" role="search" onSubmit={handleSearchSubmit}>
          {session && !isAdmin && (
            <>
              <span className="icon">⌕</span>
              <input
                type="search"
                name="q"
                placeholder="Search the catalog..."
                aria-label="Search movies"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </>
          )}
        </form>
        <nav className="navbar-links">
          <a className="active" href="#hero">Home</a>
          {session && !isAdmin && <a href="#recommended">Recommended</a>}
          {session && !isAdmin && <a href="#movies">Movies</a>}
          {isAdmin && <a href="#admin">Database</a>}
          {session && <button className="btn btn-ghost" type="button" onClick={handleLogout}>Logout</button>}
        </nav>
      </header>

      {!session && (
        <section className="section auth-section" id="auth">
          <AuthPanel
            mode={authMode}
            onModeChange={setAuthMode}
            onSubmit={handleAuthSubmit}
            message={authMessage}
          />
        </section>
      )}

      <section className="hero" id="hero">
        <div
          className="hero-bg"
          style={featuredMovie?.backdrop_path || featuredMovie?.poster_path ? {
            '--hero-img': `url(https://image.tmdb.org/t/p/w1280${featuredMovie.backdrop_path || featuredMovie.poster_path})`,
          } : undefined}
        />
        <div className="hero-gradient" />
        <div className="hero-content">
          <span className="hero-badge">{session ? 'Personalized' : 'Featured'}</span>
          <h1 className="hero-title">{featuredMovie?.title || 'Discover great movies'}</h1>
          {featuredMovie && (
            <>
              <div className="hero-meta">
                <span className="hero-rating">{getRatingInfo(featuredMovie.vote_average).label}</span>
                <span>{getReleaseYear(featuredMovie.release_date)}</span>
                <span>{featuredMovie.original_language ? featuredMovie.original_language.toUpperCase() : 'EN'}</span>
                <span>{`${featuredMovie.likesCount || 0} likes`}</span>
              </div>
              <p className="hero-desc">
                {clampText(
                  featuredMovie.overview || 'Browse the catalog, sign in, and save your likes to unlock recommendations that stay with your profile.',
                  190,
                )}
              </p>
            </>
          )}

          <div className="movie-detail-actions">
            {!session && <a className="btn btn-primary" href="#auth">Sign In</a>}
            {session && !isAdmin && (
              <>
                <a className="btn btn-primary" href="#movies">Browse All Movies</a>
                <a className="btn btn-outline" href="#recommended">Recommended For You</a>
              </>
            )}
            {isAdmin && <a className="btn btn-primary" href="#admin">Open Database Dashboard</a>}
          </div>

            {session && !isAdmin && (
              <>
                <div className="filters-bar">
                  <label className="btn-ghost" htmlFor="sortSelect">Sort</label>
                  <select id="sortSelect" value={sortMode} onChange={(event) => setSortMode(event.target.value)}>
                    <option value="popularity">Most Popular</option>
                    <option value="rating">Top Rated</option>
                    <option value="year">Newest</option>
                  </select>
                  <button className="btn btn-ghost" type="button" onClick={handleRefresh}>Reset</button>
                </div>

                <div className="genres-bar">
                  {genreOptions.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className={`genre-chip ${chip === activeGenre ? 'active' : ''}`}
                      aria-pressed={chip === activeGenre}
                      onClick={() => setActiveGenre(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </>
            )}
        </div>

      </section>

        {session && !isAdmin && (
          <section className="section profile-section">
            <div className="section-header">
              <h2 className="section-title">Your <span>Profile</span></h2>
              <div className="profile-actions">
                <span className="profile-pill">{profile?.username || session.user?.username}</span>
                <span className="profile-pill muted">{profile?.role || session.user?.role || 'user'}</span>
                <button className="btn btn-outline" type="button" onClick={handleLogout}>Logout</button>
              </div>
            </div>
            <div className="profile-stats">
              <div className="stat-card">
                <span className="stat-label">Liked Movies</span>
                <strong>{profile?.likedMovies?.length || 0}</strong>
              </div>
            </div>
            <div className="profile-liked">
              <h3 className="section-subtitle">Liked movies</h3>
              {profile?.likedMovies && profile.likedMovies.length > 0 ? (
                <div className="movies-grid profile-liked-grid">
                  {profile.likedMovies.map((movie) => (
                    <MovieCard
                      key={movie.tmdbId || movie.id}
                      movie={movie}
                      genreName={genres.find((g) => movie.genre_ids?.includes(g.id))?.name}
                      liked={true}
                      onLike={() => handleLikeMovie(movie)}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-panel">You haven't liked any movies yet.</div>
              )}
            </div>
          </section>
        )}

        {session && !isAdmin && (
          <section className="section" id="recommended">
            <div className="section-header">
              <div>
                <h2 className="section-title">Recommended <span>For You</span></h2>
                <div className="section-note">
                  {recommendedGenres.length > 0
                    ? `Matched to genres you liked: ${recommendedGenres.map((item) => item.name).join(', ')}`
                    : 'Like any movie below to get recommendations from its genres.'}
                </div>
              </div>
              {recommendedGenres.length > 0 && (
                <div className="recommended-genres">
                  {recommendedGenres.slice(0, 6).map((genreItem) => (
                    <span key={genreItem.id} className="profile-pill muted">
                      {genreItem.name} ({genreItem.count})
                    </span>
                  ))}
                </div>
              )}
            </div>

            {loadingRecommended && recommended.length === 0 ? (
              <div className="movies-grid" aria-busy="true">
                <SkeletonGrid count={5} />
              </div>
            ) : recommended.length > 0 ? (
              <>
                <div className="movies-grid">
                  {recommended.map((movie) => (
                    <MovieCard
                      key={movie.tmdbId || movie.id}
                      movie={movie}
                      genreName={movie.matchedGenres?.[0] || genres.find((genre) => movie.genre_ids?.includes(genre.id))?.name}
                      liked={Boolean((movie.id && likedMovieIds.has(movie.id)) || (movie.tmdbId && likedMovieIds.has(movie.tmdbId)))}
                      onLike={() => handleLikeMovie(movie)}
                    />
                  ))}
                </div>
                {recommendedPage < recommendedTotalPages && (
                  <div className="results-row">
                    <button
                      className="btn btn-outline"
                      type="button"
                      disabled={loadingMoreRecommended}
                      onClick={() => refreshRecommendations(recommendedPage + 1, true)}
                    >
                      {loadingMoreRecommended ? 'Loading more…' : 'Load more recommendations'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="empty-panel">
                Like any movie in All Movies below and we will recommend movies in the same genre(s) here.
              </div>
            )}
          </section>
        )}

        {session && !isAdmin && (
          <section className="section" id="movies" ref={moviesSectionRef}>
            <div className="section-header">
              <h2 className="section-title">All <span>Movies</span></h2>
              <div className="section-note">
                {searchQuery ? `Showing search results for "${searchQuery}"` : 'Movies loaded from your API-backed catalog.'}
              </div>
            </div>

            <div className="movies-grid" aria-busy={loading ? 'true' : 'false'}>
              {loading ? (
                <SkeletonGrid count={10} />
              ) : movies.length > 0 ? (
                movies.map((movie) => (
                  <MovieCard
                    key={movie.tmdbId || movie.id}
                    movie={movie}
                    genreName={genres.find((genre) => movie.genre_ids?.includes(genre.id))?.name}
                    liked={Boolean((movie.id && likedMovieIds.has(movie.id)) || (movie.tmdbId && likedMovieIds.has(movie.tmdbId)))}
                    onLike={() => handleLikeMovie(movie)}
                  />
                ))
              ) : (
                <div className="empty-panel">{error || 'No movies found for this search.'}</div>
              )}
            </div>

            <div className="results-row">
              <div className="results-count">{resultsLabel}</div>
            </div>

            {error && <div className="results-row error-row">{error}</div>}

            <div ref={sentinelRef} className="scroll-sentinel" aria-hidden="true" />
            {loadingMore && <div className="bottom-loader">Loading more movies…</div>}
          </section>
        )}

        {isAdmin && (
          <section className="section" id="admin">
            <AdminDashboard
              stats={adminStats}
              databaseInfo={adminDatabaseInfo}
              users={adminUsers}
              movies={adminMovies}
              currentAdminId={session?.user?.id}
              selectedMovie={selectedMovie}
              selectedUser={selectedAdminUser}
              selectedUserDetails={selectedAdminUserDetails}
              message={adminMessage}
              onRefresh={handleAdminRefresh}
              onDeleteMovie={handleDeleteMovie}
              onSelectUser={handleSelectAdminUser}
              onDeleteUser={handleDeleteAdminUser}
              onEditMovie={setSelectedMovie}
              onSaveMovie={handleSaveMovie}
              onCloseEditor={() => setSelectedMovie(null)}
            />
          </section>
        )}
    </>
  );
}
