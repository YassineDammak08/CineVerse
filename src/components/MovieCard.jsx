import { useEffect, useState } from 'react';

const FALLBACK_IMAGE = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="%23141820"/><stop offset="1" stop-color="%230c1017"/></linearGradient></defs><rect width="600" height="900" fill="url(%23g)"/><text x="50%" y="50%" fill="%23d2d8e5" font-size="42" text-anchor="middle" font-family="Arial, sans-serif">No Image</text></svg>';

function getPosterUrl(movie) {
  if (!movie.poster_path) {
    return FALLBACK_IMAGE;
  }

  if (movie.poster_path.startsWith('http')) {
    return movie.poster_path;
  }

  return `https://image.tmdb.org/t/p/w780${movie.poster_path}`;
}

function getReleaseYear(dateString) {
  return dateString ? dateString.slice(0, 4) : 'N/A';
}

function getRatingInfo(score) {
  const rating = Number(score);
  if (!Number.isFinite(rating)) {
    return { label: 'Rating N/A' };
  }

  return { label: `Rating ${rating.toFixed(1)}/10` };
}

export default function MovieCard({ movie, genreName, liked, onLike }) {
  const [animating, setAnimating] = useState(false);
  const ratingInfo = getRatingInfo(movie.vote_average);

  useEffect(() => {
    return () => {
      setAnimating(false);
    };
  }, []);

  const handleLike = () => {
    setAnimating(true);
    window.setTimeout(() => setAnimating(false), 600);
    onLike?.();
  };

  return (
    <article className="movie-card">
      <div className="movie-card-poster">
        <img
          loading="lazy"
          src={getPosterUrl(movie)}
          alt={movie.title || 'Movie poster'}
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = FALLBACK_IMAGE;
          }}
        />
        <div className="movie-card-rating">{ratingInfo.label}</div>
        <div className="movie-card-overlay">
          <a
            className="btn btn-primary"
            href={`https://www.themoviedb.org/movie/${movie.tmdbId || movie.id}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            View details
          </a>
          <span className="movie-card-overview">
            {movie.overview ? movie.overview.slice(0, 90).trim().concat(movie.overview.length > 90 ? '...' : '') : 'No overview available.'}
          </span>
        </div>
      </div>

      <div className="movie-card-body">
        <div className="movie-card-title">{movie.title || 'Untitled'}</div>
        <div className="movie-card-meta">
          <span>{getReleaseYear(movie.release_date)}</span>
          <span className="movie-card-genre">{genreName || (movie.original_language || 'EN').toUpperCase()}</span>
          <span className="movie-card-like-block">
            <button
              type="button"
              className={`icon-btn ${liked ? 'pulse' : ''} ${animating ? 'active' : ''}`}
              aria-pressed={liked}
              aria-label={liked ? 'Unlike movie' : 'Like movie'}
              onClick={handleLike}
              title={liked ? 'Unlike' : 'Like'}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 6 4 4 6.5 4c1.74 0 3.41.81 4.5 2.09C12.09 4.81 13.76 4 15.5 4 18 4 20 6 20 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </button>
            <span className="movie-card-like-count">{movie.likesCount || 0}</span>
          </span>
        </div>
      </div>
    </article>
  );
}