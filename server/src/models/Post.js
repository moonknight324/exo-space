import mongoose from 'mongoose';

export const POST_TYPES = [
  'discussion',
  'question',
  'sky_sighting',
  'aurora_sighting',
  'satellite_sighting',
  'astrophotography'
];

export const TARGET_MODELS = ['Launch', 'Apod', 'SpaceWeather', 'NewsArticle'];

const geoLocationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (coords) =>
          Array.isArray(coords) &&
          coords.length === 2 &&
          coords[0] >= -180 &&
          coords[0] <= 180 &&
          coords[1] >= -90 &&
          coords[1] <= 90,
        message: 'Coordinates must be [longitude, latitude] within valid bounds'
      }
    },
    placeName: { type: String, trim: true, maxlength: 140 }
  },
  { _id: false }
);

const postSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    postType: { type: String, enum: POST_TYPES, required: true },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 180 },
    body: { type: String, required: true, trim: true, maxlength: 5000 },
    tags: [{ type: String, lowercase: true, trim: true, maxlength: 40 }],
    mediaUrls: [{ type: String, trim: true }],

    targetModel: { type: String, enum: TARGET_MODELS },
    targetRef: { type: mongoose.Schema.Types.ObjectId, refPath: 'targetModel' },

    location: { type: geoLocationSchema, default: undefined },
    kpAtSighting: { type: Number },
    isVerifiedSighting: { type: Boolean, default: false },

    upvotes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    upvoteCount: { type: Number, default: 0 },
    commentCount: { type: Number, default: 0 },
    isPinned: { type: Boolean, default: false },
    isHidden: { type: Boolean, default: false },
    moderationReason: { type: String, default: null },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

postSchema.index({ isHidden: 1, isPinned: -1, createdAt: -1 });
postSchema.index({ isHidden: 1, upvoteCount: -1, createdAt: -1 });
postSchema.index({ postType: 1, createdAt: -1 });
postSchema.index({ author: 1, createdAt: -1 });
postSchema.index({ targetModel: 1, targetRef: 1, createdAt: -1 });
postSchema.index({ location: '2dsphere' }, { sparse: true });
postSchema.index({ title: 'text', body: 'text', tags: 'text' });

export const Post = mongoose.model('Post', postSchema);
