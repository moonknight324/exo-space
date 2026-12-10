import mongoose from 'mongoose';

const badgeSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    unlockedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 3,
      maxlength: 30
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    passwordHash: {
      type: String,
      select: false
    },
    googleId: {
      type: String,
      sparse: true,
      unique: true
    },
    authProviders: [
      {
        type: String,
        enum: ['local', 'google']
      }
    ],
    avatarUrl: { type: String, default: '' },
    bio: { type: String, maxlength: 240, default: '' },
    role: {
      type: String,
      enum: ['user', 'moderator', 'admin'],
      default: 'user'
    },
    isBanned: { type: Boolean, default: false },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
      city: { type: String, default: '' }
    },
    passport: {
      xp: { type: Number, default: 0 },
      apodStreak: { type: Number, default: 0 },
      lastApodCheckIn: { type: Date },
      sightingsCount: { type: Number, default: 0 },
      watchPartiesJoined: { type: Number, default: 0 },
      badges: [badgeSchema]
    }
  },
  { timestamps: true }
);

userSchema.index({ role: 1 });
userSchema.index({ 'passport.xp': -1 });

export const User = mongoose.model('User', userSchema);
