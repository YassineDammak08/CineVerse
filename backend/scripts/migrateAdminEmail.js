#!/usr/bin/env node
import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Movie from '../models/Movie.js';

const OLD_EMAIL = 'admin@movievault.local';
const NEW_EMAIL = 'admin@cineverse.local';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/movie_app';

async function run() {
  console.log(`Connecting to MongoDB: ${MONGODB_URI}`);
  try {
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
    });

    console.log('Connected to MongoDB');

    const user = await User.findOne({ email: OLD_EMAIL });
    if (user) {
      user.email = NEW_EMAIL;
      await user.save();
      console.log(`Updated user ${user._id} email -> ${NEW_EMAIL}`);
    } else {
      console.log('No user found with the old admin email.');
    }

    const res = await Movie.updateMany(
      { 'likedBy.userEmail': OLD_EMAIL },
      { $set: { 'likedBy.$[elem].userEmail': NEW_EMAIL } },
      { arrayFilters: [{ 'elem.userEmail': OLD_EMAIL }] }
    );

    const modified = res.modifiedCount ?? res.nModified ?? 0;
    console.log(`Movies updated (likedBy.userEmail changed): ${modified}`);

    console.log('Migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message || err);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

run();
