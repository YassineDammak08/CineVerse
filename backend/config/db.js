import mongoose from 'mongoose';

export async function connectDatabase(connectionString) {
  mongoose.set('strictQuery', true);

  if (!connectionString) {
    throw new Error('MONGODB_URI is required in environment variables');
  }

  try {
    await mongoose.connect(connectionString, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      retryWrites: true,
      maxPoolSize: 10,
    });
    console.log('✓ MongoDB connected successfully');
  } catch (error) {
    console.error('✗ MongoDB connection failed:', error.message);
    console.error('MongoDB URI format check - should be: mongodb+srv://username:password@host/db');
    throw error;
  }
}