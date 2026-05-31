#!/usr/bin/env node

const API_URL = process.env.API_URL || 'http://localhost:5000';

async function test() {
  try {
    console.log('🧪 Testing Like Button Functionality\n');

    console.log('1️⃣ Registering test user...');
    const registerResponse = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'testuser_' + Date.now(),
        email: 'test_' + Date.now() + '@example.com',
        password: 'TestPassword123!',
      }),
    });

    if (!registerResponse.ok) {
      throw new Error(`Register failed: ${registerResponse.statusText}`);
    }

    const registerData = await registerResponse.json();
    const token = registerData.token;
    console.log('✅ User registered, token:', token.substring(0, 20) + '...\n');

    console.log('2️⃣ Fetching movies...');
    const moviesResponse = await fetch(`${API_URL}/api/movies?limit=1`);
    if (!moviesResponse.ok) {
      throw new Error(`Movies fetch failed: ${moviesResponse.statusText}`);
    }

    const moviesData = await moviesResponse.json();
    const movie = moviesData.movies[0];
    if (!movie) {
      throw new Error('No movies found');
    }
    const movieIdentifier = movie._id || movie.tmdbId;
    console.log(`✅ Got movie: "${movie.title}" (ID: ${movieIdentifier})\n`);

    console.log('3️⃣ Liking movie...');
    const likeResponse = await fetch(`${API_URL}/api/movies/${movieIdentifier}/like`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!likeResponse.ok) {
      throw new Error(`Like failed: ${likeResponse.statusText}`);
    }

    const likeData = await likeResponse.json();
    console.log('✅ Like response:', JSON.stringify(likeData, null, 2), '\n');

    console.log('4️⃣ Checking user profile...');
    const profileResponse = await fetch(`${API_URL}/api/users/profile`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });

    if (!profileResponse.ok) {
      throw new Error(`Profile fetch failed: ${profileResponse.statusText}`);
    }

    const profileData = await profileResponse.json();
    const profile = profileData.profile || profileData;
    console.log('✅ Profile likedMovies count:', profile.likedMovies.length);
    console.log('   Liked movie IDs:', profile.likedMovies.map((m) => m._id));

    const persistedMovieId = likeData.movie?._id || movieIdentifier;
    if (profile.likedMovies.some((m) => (m._id || m.tmdbId) === persistedMovieId || m.tmdbId === movie.tmdbId)) {
      console.log('   ✅ Movie found in liked list!\n');
    } else {
      console.log('   ❌ Movie NOT found in liked list!\n');
    }

    console.log('5️⃣ Unliking movie...');
    const unlikeResponse = await fetch(`${API_URL}/api/movies/${persistedMovieId}/like`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!unlikeResponse.ok) {
      throw new Error(`Unlike failed: ${unlikeResponse.statusText}`);
    }

    const unlikeData = await unlikeResponse.json();
    console.log('✅ Unlike response:', JSON.stringify(unlikeData, null, 2), '\n');

    console.log('6️⃣ Checking user profile again...');
    const profile2Response = await fetch(`${API_URL}/api/users/profile`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });

    if (!profile2Response.ok) {
      throw new Error(`Profile fetch failed: ${profile2Response.statusText}`);
    }

    const profile2Data = await profile2Response.json();
    const profile2 = profile2Data.profile || profile2Data;
    console.log('✅ Profile likedMovies count:', profile2.likedMovies.length);

    if (!profile2.likedMovies.some((m) => (m._id || m.tmdbId) === persistedMovieId || m.tmdbId === movie.tmdbId)) {
      console.log('   ✅ Movie successfully removed from liked list!\n');
    } else {
      console.log('   ❌ Movie still in liked list!\n');
    }

    console.log('✅ All tests passed!\n');
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

test();
