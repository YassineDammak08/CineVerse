import { useState } from 'react';

export default function AuthPanel({ mode, onModeChange, onSubmit, message }) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    await onSubmit({ mode, username, email, password });
    if (mode === 'register') {
      setUsername('');
    }
    setPassword('');
  };

  return (
    <div className="auth-panel">
      <div className="auth-copy">
        <span className="hero-badge">Secure access</span>
        <h2 className="section-title">Sign in to unlock your <span>movie profile</span></h2>
        <p className="section-note">Search, discover, and save your favorite movies in one place.</p>
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="auth-switch">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => onModeChange('login')}>Login</button>
          <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => onModeChange('register')}>Register</button>
        </div>

        {mode === 'register' && (
          <label>
            Username
            <input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Your name" required />
          </label>
        )}

        <label>
          Email
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
        </label>

        <label>
          Password
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" required minLength={8} />
        </label>

        <button className="btn btn-primary auth-submit" type="submit">
          {mode === 'register' ? 'Create account' : 'Sign in'}
        </button>

        {message && <p className="auth-message">{message}</p>}
      </form>
    </div>
  );
}