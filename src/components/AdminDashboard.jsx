import { useEffect, useMemo, useState, useRef, Fragment } from 'react';

function MovieEditor({ movie, onSave, onClose }) {
  const [draft, setDraft] = useState({
    title: movie.title || '',
    overview: movie.overview || '',
    vote_average: movie.vote_average || 0,
    likesCount: movie.likesCount || 0,
    release_date: movie.release_date || '',
    original_language: movie.original_language || 'en',
    popularity: movie.popularity || 0,
  });

  useEffect(() => {
    setDraft({
      title: movie.title || '',
      overview: movie.overview || '',
      vote_average: movie.vote_average || 0,
      likesCount: movie.likesCount || 0,
      release_date: movie.release_date || '',
      original_language: movie.original_language || 'en',
      popularity: movie.popularity || 0,
    });
  }, [movie]);

  return (
    <div className="admin-editor">
      <div className="admin-editor-head">
        <strong>Edit movie</strong>
        <button className="btn btn-ghost" type="button" onClick={onClose}>Close</button>
      </div>
      <div className="admin-form-grid">
        <label>
          Title
          <input value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} />
        </label>
        <label>
          Release year
          <input value={draft.release_date} onChange={(event) => setDraft((current) => ({ ...current, release_date: event.target.value }))} />
        </label>
        <label>
          Vote average
          <input type="number" step="0.1" value={draft.vote_average} onChange={(event) => setDraft((current) => ({ ...current, vote_average: Number(event.target.value) }))} />
        </label>
        <label>
          Likes count
          <input type="number" step="1" value={draft.likesCount} onChange={(event) => setDraft((current) => ({ ...current, likesCount: Number(event.target.value) }))} />
        </label>
        <label>
          Language
          <input value={draft.original_language} onChange={(event) => setDraft((current) => ({ ...current, original_language: event.target.value }))} />
        </label>
        <label>
          Popularity
          <input type="number" step="0.1" value={draft.popularity} onChange={(event) => setDraft((current) => ({ ...current, popularity: Number(event.target.value) }))} />
        </label>
      </div>
      <label>
        Overview
        <textarea rows="4" value={draft.overview} onChange={(event) => setDraft((current) => ({ ...current, overview: event.target.value }))} />
      </label>
      <div className="admin-editor-actions">
        <button className="btn btn-primary" type="button" onClick={() => onSave(movie.id, draft)}>Save changes</button>
      </div>
    </div>
  );
}

export default function AdminDashboard({
  stats,
  databaseInfo,
  users,
  movies,
  currentAdminId,
  selectedMovie,
  selectedUser,
  selectedUserDetails,
  message,
  onRefresh,
  onDeleteMovie,
  onSelectUser,
  onDeleteUser,
  onEditMovie,
  onSaveMovie,
  onCloseEditor,
}) {
  const movieEditorRef = useRef(null);

  const statsCards = useMemo(() => ([
    { label: 'Total users', value: stats?.totalUsers || 0 },
    { label: 'Total movies', value: stats?.totalMovies || 0 },
    { label: 'Total likes', value: stats?.totalLikes || 0 },
  ]), [stats]);

  useEffect(() => {
    if (selectedMovie && movieEditorRef.current) {
      movieEditorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [selectedMovie]);

  return (
    <div className="admin-dashboard">
      <div className="section-header">
        <h2 className="section-title">Admin <span>Dashboard</span></h2>
        <div className="section-actions">
          <button className="btn btn-outline" type="button" onClick={onRefresh}>Refresh</button>
        </div>
      </div>

      <div className="profile-stats admin-stats">
        {statsCards.map((item) => (
          <div className="stat-card" key={item.label}>
            <span className="stat-label">{item.label}</span>
            <strong>{item.value}</strong>
          </div>
        ))}
      </div>

      <div className="admin-panel">
        <h3>Database Information</h3>
        <div className="profile-stats admin-stats">
          <div className="stat-card">
            <span className="stat-label">Engine</span>
            <strong>{databaseInfo?.engine || 'PostgreSQL'}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Database</span>
            <strong>{databaseInfo?.name || 'N/A'}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Tables</span>
            <strong>{(databaseInfo?.tables || databaseInfo?.collections || []).length}</strong>
          </div>
        </div>
        <div className="admin-user-subsection">
          <h4>Tables</h4>
          {(databaseInfo?.tables || databaseInfo?.collections)?.length ? (
            <ul className="admin-bullets">
              {(databaseInfo.tables || databaseInfo.collections).map((table) => (
                <li key={table}>{table}</li>
              ))}
            </ul>
          ) : <div className="admin-empty">No tables found.</div>}
        </div>
      </div>

      {message && <div className="admin-message">{message}</div>}

      <div className="admin-grid">
        <div className="admin-panel">
          <h3>Users</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <Fragment key={user.id}>
                    <tr>
                      <td>{user.username}</td>
                      <td>
                        <button
                          type="button"
                          className={`btn-linkish ${selectedUser?.id === user.id ? 'active' : ''}`}
                          onClick={() => onSelectUser(user)}
                        >
                          {user.email}
                        </button>
                      </td>
                      <td>{user.role}</td>
                    </tr>

                    {selectedUser?.id === user.id && selectedUserDetails && (
                      <tr key={`${user.id}-details`} className="user-details-row">
                        <td colSpan="3">
                          <div className="admin-user-detail-inline">
                            <div className="admin-user-detail-head">
                              <strong>{selectedUserDetails.user?.username || selectedUser?.username}</strong>
                              {String(selectedUserDetails.user?.id || '') === String(currentAdminId || '') ? (
                                <span className="admin-empty">You cannot delete your own admin account.</span>
                              ) : (
                                <button className="btn btn-outline" type="button" onClick={() => onDeleteUser(selectedUserDetails.user?.id)}>Delete user</button>
                              )}
                            </div>

                            <div className="admin-user-subsection">
                              <h4>Liked movies ({selectedUserDetails.likedMovies?.length || 0})</h4>
                              {selectedUserDetails.likedMovies?.length ? (
                                <ul className="admin-bullets">
                                  {selectedUserDetails.likedMovies.map((movie) => (
                                    <li key={movie.id}>{movie.title}</li>
                                  ))}
                                </ul>
                              ) : <div className="admin-empty">No liked movies yet.</div>}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

        </div>

        <div className="admin-panel">
          <h3>Movies</h3>

          {selectedMovie && (
            <div ref={movieEditorRef}>
              <MovieEditor
                movie={selectedMovie}
                onSave={onSaveMovie}
                onClose={onCloseEditor}
              />
            </div>
          )}

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>TMDB</th>
                  <th>Rating</th>
                  <th>Likes</th>
                  <th>Liked by</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {movies?.length ? movies.map((movie) => (
                  <tr key={movie.id}>
                    <td>{movie.title || 'Untitled'}</td>
                    <td>{movie.tmdbId || 'N/A'}</td>
                    <td>{Number(movie.vote_average || 0).toFixed(1)}</td>
                    <td>{movie.likesCount || 0}</td>
                    <td>
                      {movie.likedBy?.length ? (
                        <ul className="admin-like-list">
                          {movie.likedBy.map((like) => (
                            <li key={like.userId || like.userEmail}>
                              {like.user?.username || like.userEmail || 'Unknown user'}
                              {like.user?.email ? ` (${like.user.email})` : ''}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="admin-empty">No likes</span>
                      )}
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <button className="btn btn-ghost" type="button" onClick={() => onEditMovie(movie)}>Edit</button>
                        <button className="btn btn-ghost" type="button" onClick={() => onDeleteMovie(movie.id)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="6">
                      <div className="admin-empty">No movies are stored yet. Liked or imported movies will appear here.</div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
