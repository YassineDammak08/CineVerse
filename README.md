<p align="center">
  <img src="logo1.png" alt="CineVerse logo" width="150" />
</p>

<h1 align="center">CineVerse</h1>

<p align="center">
  Full-stack movie discovery, genre-based recommendation, and admin analytics platform built with <strong>React</strong>, <strong>Express</strong>, <strong>PostgreSQL 17</strong>, and the <strong>TMDB API</strong>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white" alt="React 18" />
  <img src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" alt="Express 4" />
  <img src="https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 17" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose" />
  <img src="https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white" alt="Vite 5" />
</p>

---

## Features

- **TMDB Live Catalog:** Browse popular movies with infinite scroll, sort by popularity/rating/release year, filter by genre chips, and search with automatic jump-to-results scrolling.
- **Genre-Based Recommendations:** Liking movies dynamically unlocks a **Recommended For You** feed weighted by the genres you like, merging persisted database favorites with TMDB `/discover/movie` results and refreshing automatically on every like/unlike.
- **Transactional Likes in PostgreSQL:** Normalized `users`, `movies`, and `movie_likes` tables using UUID primary keys, foreign-key `ON DELETE CASCADE`, and row-locked transactions (`FOR UPDATE`).
- **JWT Authentication:** Account registration and login with `bcryptjs` password hashing and Zod request validation.
- **Admin Dashboard:** Inspect PostgreSQL engine & table counts, view users and their liked movies, see per-movie **Liked by** user breakdowns, edit movie metadata, and delete users or movies with automatic cascade reconciliation.
- **Development Fallback Mode:** Falls back to an in-memory TMDB demo mode in development if PostgreSQL is unreachable.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite 5, Custom CSS |
| Backend | Node.js (ESM), Express 4, Zod, Helmet, Rate Limiter |
| Database | PostgreSQL 17 (`node-postgres` / `pg` connection pool) |
| Auth | JSON Web Tokens (`jsonwebtoken`) + `bcryptjs` |
| External API | The Movie Database (TMDB) v3 |
| Infrastructure | Docker Compose (`postgres:17-alpine`) |

---

## Database Schema

Schema is automatically initialized on startup from [`backend/db/schema.sql`](backend/db/schema.sql):

| Table | Purpose | Key Columns & Constraints |
| --- | --- | --- |
| `users` | User accounts & roles | `id` (UUID PK), `username`, `email` (unique + lowercase index), `password_hash`, `role` |
| `movies` | Persisted liked/edited movies | `id` (UUID PK), `tmdb_id` (unique int), `genre_ids` (`INTEGER[]` GIN index), `likes_count` |
| `movie_likes` | Many-to-many user likes | `user_id` (FK `ON DELETE CASCADE`), `movie_id` (FK `ON DELETE CASCADE`), PK `(user_id, movie_id)` |

---

## Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/YassineDammak08/CineVerse.git
cd CineVerse
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Update `.env` with your [TMDB API key](https://www.themoviedb.org/settings/api) and a strong `JWT_SECRET`:

```env
PORT=5000
CLIENT_ORIGIN=http://localhost:5173,http://127.0.0.1:5173
DATABASE_URL=postgresql://cineverse:cineverse_dev_password@127.0.0.1:5432/cineverse
POSTGRES_DB=cineverse
POSTGRES_USER=cineverse
POSTGRES_PASSWORD=cineverse_dev_password
JWT_SECRET=change_this_to_a_long_random_secret
JWT_EXPIRES_IN=7d
TMDB_API_KEY=your_tmdb_api_key_here
NODE_ENV=development
VITE_API_URL=
```

> Leave `VITE_API_URL` empty in local development so Vite proxies `/api` requests to `http://localhost:5000`.

### 3. Start PostgreSQL & Run the App

```bash
docker compose up -d
npm run test:db
npm run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:5000`
- **Health Check:** `http://localhost:5000/api/health`

### Default Development Admin Account

Automatically seeded on startup when `NODE_ENV !== 'production'`:

- **Email:** `admin@cineverse.local`
- **Password:** `Admin123!`

---

## PostgreSQL Terminal Guide

Manage the database container and run SQL directly from your terminal:

```bash
# Start / check / stop PostgreSQL container
docker compose up -d
docker compose ps
docker compose logs -f postgres
docker compose stop

# Open interactive psql shell
docker exec -it cineverse-postgres psql -U cineverse -d cineverse
```

Common `psql` commands:

```sql
\dt                                  -- List tables
\d movie_likes                       -- Inspect table columns & foreign keys
SELECT id, username, email, role FROM users;
SELECT id, tmdb_id, title, likes_count FROM movies;
SELECT u.username, u.email, m.title
FROM movie_likes ml
JOIN users u ON u.id = ml.user_id
JOIN movies m ON m.id = ml.movie_id;
```

---

## Scripts & Verification

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite frontend (`5173`) and Express backend (`5000`) concurrently |
| `npm run dev:client` | Start Vite frontend only |
| `npm run dev:server` | Start Express backend only |
| `npm run build` | Build production frontend into `dist/` |
| `npm run test:db` | Test PostgreSQL connection, schema tables, and row counts |
| `npm run diagnose` | Verify env vars, required files, PostgreSQL, and npm packages |
| `npm run test:like` | End-to-end test: register, fetch movies, like, recommendations, profile, unlike |

---

## API Endpoints

| Group | Endpoints |
| --- | --- |
| Health | `GET /api/health` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Users | `GET /api/users/profile` |
| Movies | `GET /api/movies`, `GET /api/movies/recommended`, `GET /api/movies/:id`, `POST /api/movies`, `POST /api/movies/:id/like` |
| Admin | `GET /api/admin/stats`, `GET /api/admin/database-info`, `GET /api/admin/users`, `GET /api/admin/users/:id`, `DELETE /api/admin/users/:id`, `GET /api/admin/movies`, `PUT /api/admin/movies/:id`, `DELETE /api/admin/movies/:id` |

---

## Project Structure

```text
CineVerse/
├── backend/
│   ├── config/          # PostgreSQL pool (db.js) & dev admin seeder (seedAdmin.js)
│   ├── db/              # Relational SQL schema, triggers, and indexes (schema.sql)
│   ├── middleware/      # JWT auth, UUID validation, and error handling
│   ├── models/          # SQL data-access repositories (User.js, Movie.js)
│   ├── routes/          # Express route handlers + dev demo fallback
│   ├── services/        # TMDB client (tmdb.js) & recommendation/like logic (movieCatalog.js)
│   ├── app.js           # Express app configuration
│   ├── server.js        # Server bootstrap & graceful shutdown
│   ├── test-db.js       # PostgreSQL connection & table check
│   └── diagnose.js      # Environment & dependency diagnostic check
├── src/
│   ├── components/      # AuthPanel, MovieCard, AdminDashboard, SkeletonGrid
│   ├── lib/api.js       # Fetch client with JWT bearer header
│   ├── App.jsx          # Main React app & state management
│   └── main.jsx         # React root entry
├── docker-compose.yml   # PostgreSQL 17 Docker service
├── style.css            # Application stylesheet
├── test-like-button.js  # API like & recommendation verification script
└── PROJECT_ANALYSIS.txt # Detailed technical architecture & PostgreSQL terminal manual
```
