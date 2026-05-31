# CineVerse

<p align="center">
  <img src="logo1.png" alt="CineVerse logo" width="160" />
</p>

CineVerse is a full-stack movie catalog app built with React, Vite, Express, MongoDB, and The Movie Database (TMDB) API.

![License](https://img.shields.io/badge/license-MIT-yellow.svg)
![Node.js](https://img.shields.io/badge/node-%3E%3D16-brightgreen)

The app lets users browse popular TMDB movies, search the catalog, filter by genres, create an account, like movies, and receive simple recommendations. Admin users can inspect users, movie data, and database stats.

## Tech Stack

- Frontend: React 18, Vite, CSS
- Backend: Node.js, Express
- Database: MongoDB local or MongoDB Atlas through Mongoose
- Authentication: JWT
- Password hashing: bcryptjs
- Movie data source: TMDB API

## Project Structure

```text
movies_app/
  backend/
    app.js
    server.js
    config/
    middleware/
    models/
    routes/
    services/
    scripts/
  src/
    App.jsx
    main.jsx
    components/
    lib/
  .env
  .env.example
  index.html
  package.json
  style.css
  vite.config.js
```

## Environment

Create or update `.env` using `.env.example` as the template.

Recommended local development values:

```env
PORT=5000
CLIENT_ORIGIN=http://localhost:5173,http://127.0.0.1:5173
MONGODB_URI=mongodb://127.0.0.1:27017/movie_app
JWT_SECRET=change_this_to_a_long_random_secret
JWT_EXPIRES_IN=7d
TMDB_API_KEY=your_tmdb_api_key_here
NODE_ENV=development
VITE_API_URL=
```

`VITE_API_URL` should stay empty in local development. Vite proxies `/api` requests to the backend.

## Install

```powershell
npm install
```

## Run The App

Start backend and frontend together:

```powershell
npm run dev
```

Or start them separately:

```powershell
npm run server
npm run dev:client -- --host 127.0.0.1
```

Frontend:

```text
http://127.0.0.1:5173
```

Backend health check:

```text
http://localhost:5000/api/health
```

## MongoDB

The app is configured for local MongoDB:

```text
mongodb://127.0.0.1:27017/movie_app
```

Current active collections:

- `movies`
- `users`

The old `reviews` collection was removed from the local database.

## Main Features

- Register and login
- JWT-authenticated sessions
- Browse TMDB movies
- Search movies
- Sort movies by popularity, rating, or release date
- Filter visible movies by genre
- Like and unlike movies
- Persist liked movies in MongoDB
- View liked movies on your profile page
- Admin dashboard for stats, users, movies, and database info
- Local fallback demo mode if MongoDB is unavailable

## API Overview

Auth:

```text
POST /api/auth/register
POST /api/auth/login
GET  /api/auth/me
```

Users:

```text
GET /api/users/profile
```

Movies:

```text
GET  /api/movies
GET  /api/movies/:id
POST /api/movies/:id/like
GET  /api/movies/recommended
```

Admin:

```text
GET    /api/admin/stats
GET    /api/admin/database-info
GET    /api/admin/users
GET    /api/admin/users/:id
DELETE /api/admin/users/:id
GET    /api/admin/movies
PUT    /api/admin/movies/:id
DELETE /api/admin/movies/:id
```

## Useful Scripts

```powershell
npm run dev
npm run dev:client
npm run dev:server
npm run server
npm run build
npm run preview
npm run test:db
npm run diagnose
npm run test:like
npm run seed:interactions
```

## GitHub & Repository

- **Add a LICENSE file:** Recommended `MIT` license. Create a `LICENSE` file at the repository root.
- **Add a .gitignore:** Ensure `node_modules/`, `.env`, and build artifacts are ignored. Example entries:

```
node_modules/
.env
dist/
build/
```

- **Commit & push example:**

```bash
git add .
git commit -m "chore: add project README improvements and GitHub files"
git push origin main
```

Include a short `CONTRIBUTING.md` if you expect external contributions.

## Verification

These checks should pass:

```powershell
npm run test:db
npm run build
npm run test:like
```

Expected result:

- MongoDB connects to `movie_app`
- React production build completes
- Register, fetch movies, like, profile check, unlike all pass

## Notes

- TMDB discover/search is used as the source of movie catalog data.
- Movies are saved to MongoDB when users interact with them, especially when liking a movie.
- Passwords are stored hashed with bcrypt and should never be displayed directly.
- Keep `.env` private and do not commit real secrets.
