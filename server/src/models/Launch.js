import mongoose from 'mongoose';

const vidUrlSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true },
    url: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const launchSchema = new mongoose.Schema(
  {
    externalId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    net: { type: Date, required: true },
    status: {
      id: { type: Number },
      name: { type: String, trim: true },
      abbrev: { type: String, trim: true }
    },
    provider: {
      name: { type: String, trim: true },
      countryCode: { type: String, trim: true }
    },
    rocket: {
      name: { type: String, trim: true },
      family: { type: String, trim: true }
    },
    mission: {
      name: { type: String, trim: true },
      description: { type: String },
      type: { type: String, trim: true },
      orbit: { type: String, trim: true }
    },
    pad: {
      name: { type: String, trim: true },
      locationName: { type: String, trim: true },
      latitude: { type: Number },
      longitude: { type: Number }
    },
    imageUrl: { type: String, trim: true },
    webcastLive: { type: Boolean, default: false },
    vidUrls: [vidUrlSchema],
    isPinned: { type: Boolean, default: false },
    commentCount: { type: Number, default: 0 },
    lastSyncedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

launchSchema.index({ net: 1, 'status.abbrev': 1 });
launchSchema.index({ 'provider.name': 1, net: 1 });
launchSchema.index({ name: 'text', 'mission.description': 'text', 'provider.name': 'text' });

export const Launch = mongoose.model('Launch', launchSchema);
