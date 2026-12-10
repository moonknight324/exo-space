import mongoose from 'mongoose';

const apodSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true, trim: true },
    explanation: { type: String, required: true },
    mediaType: { type: String, enum: ['image', 'video'], required: true },
    url: { type: String, required: true, trim: true },
    hdUrl: { type: String, trim: true },
    copyright: { type: String, default: 'Public Domain', trim: true },
    upvoteCount: { type: Number, default: 0 },
    commentCount: { type: Number, default: 0 }
  },
  { timestamps: true }
);

apodSchema.index({ date: -1 });

export const Apod = mongoose.model('Apod', apodSchema);
