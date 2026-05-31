export default function SkeletonGrid({ count = 10 }) {
  return Array.from({ length: count }).map((_, index) => (
    <div className="movie-card skeleton" key={index}>
      <div className="movie-card-poster">
        <div className="skeleton-rect" />
      </div>
      <div className="movie-card-body">
        <div className="skeleton-line long" />
        <div className="skeleton-line short" />
        <div className="skeleton-line long" />
        <div className="skeleton-line long" />
      </div>
    </div>
  ));
}