import mongoose from 'mongoose';

const movieSchema = new mongoose.Schema(
  {
    tmdbId: { type: Number, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true },
    poster_path: { type: String, default: '' },
    backdrop_path: { type: String, default: '' },
    overview: { type: String, default: '' },
    genre_ids: { type: [Number], default: [] },
    vote_average: { type: Number, default: 0 },
    likesCount: { type: Number, default: 0 },
    release_date: { type: String, default: '' },
    original_language: { type: String, default: 'en' },
    popularity: { type: Number, default: 0 },
    likedBy: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        userEmail: { type: String },
      },
    ],
  },
  { timestamps: true },
);

movieSchema.index({ title: 'text', overview: 'text' });
movieSchema.index({ genre_ids: 1 });
movieSchema.index({ vote_average: -1 });
movieSchema.index({ popularity: -1 });
movieSchema.index({ release_date: -1 });
movieSchema.index({ 'likedBy.userId': 1 });

export default mongoose.model('Movie', movieSchema);