import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../config/db.js';

export function formatUser(row, { includePassword = false } = {}) {
  if (!row) return null;

  const user = {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

  if (includePassword) {
    user.passwordHash = row.password_hash;
  }

  return user;
}

const User = {
  async findById(id, { includePassword = false } = {}) {
    const result = await query(
      `SELECT id, username, email, password_hash, role, created_at, updated_at
       FROM users
       WHERE id = $1`,
      [id],
    );

    return formatUser(result.rows[0], { includePassword });
  },

  async findByEmail(email, { includePassword = false } = {}) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const result = await query(
      `SELECT id, username, email, password_hash, role, created_at, updated_at
       FROM users
       WHERE LOWER(email) = LOWER($1)`,
      [normalizedEmail],
    );

    return formatUser(result.rows[0], { includePassword });
  },

  async create({ username, email, password, role = 'user' }) {
    const cleanUsername = String(username || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);

    const result = await query(
      `INSERT INTO users (username, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, username, email, role, created_at, updated_at`,
      [cleanUsername, cleanEmail, passwordHash, role],
    );

    return formatUser(result.rows[0]);
  },

  comparePassword(candidatePassword, passwordHash) {
    return bcrypt.compare(candidatePassword, passwordHash);
  },

  async listAll() {
    const result = await query(
      `SELECT id, username, email, role, created_at, updated_at
       FROM users
       ORDER BY created_at DESC`,
    );

    return result.rows.map((row) => formatUser(row));
  },

  async countAll() {
    const result = await query('SELECT COUNT(*)::int AS total FROM users');
    return result.rows[0]?.total || 0;
  },

  async updateEmail(oldEmail, newEmail) {
    const cleanOld = String(oldEmail || '').trim().toLowerCase();
    const cleanNew = String(newEmail || '').trim().toLowerCase();

    return withTransaction(async (client) => {
      const userResult = await client.query(
        `UPDATE users
         SET email = $2
         WHERE LOWER(email) = LOWER($1)
         RETURNING id, username, email, role, created_at, updated_at`,
        [cleanOld, cleanNew],
      );

      const likesResult = await client.query(
        `UPDATE movie_likes
         SET user_email = $2
         WHERE LOWER(user_email) = LOWER($1)`,
        [cleanOld, cleanNew],
      );

      return {
        user: formatUser(userResult.rows[0]),
        updatedLikesCount: likesResult.rowCount || 0,
      };
    });
  },

  async deleteUserAndReconcileLikes(userId) {
    return withTransaction(async (client) => {
      const likedRows = await client.query(
        'SELECT movie_id FROM movie_likes WHERE user_id = $1',
        [userId],
      );
      const affectedMovieIds = likedRows.rows.map((row) => row.movie_id);

      const deletedUserResult = await client.query(
        'DELETE FROM users WHERE id = $1 RETURNING id',
        [userId],
      );

      if (!deletedUserResult.rowCount) {
        return false;
      }

      if (affectedMovieIds.length > 0) {
        await client.query(
          `UPDATE movies m
           SET likes_count = (
             SELECT COUNT(*)::int
             FROM movie_likes ml
             WHERE ml.movie_id = m.id
           )
           WHERE m.id = ANY($1::uuid[])`,
          [affectedMovieIds],
        );

        await client.query(
          'DELETE FROM movies WHERE id = ANY($1::uuid[]) AND likes_count <= 0',
          [affectedMovieIds],
        );
      }

      return true;
    });
  },
};

export default User;
