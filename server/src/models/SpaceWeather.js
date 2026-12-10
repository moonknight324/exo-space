import mongoose from 'mongoose';

const spaceWeatherSchema = new mongoose.Schema(
  {
    timeTag: { type: Date, required: true, unique: true },
    kpIndex: { type: Number, required: true },
    estimatedKp: { type: Number },
    stormLevel: {
      type: String,
      enum: ['Quiet', 'Unsettled', 'G1 Minor', 'G2 Moderate', 'G3 Strong', 'G4 Severe', 'G5 Extreme'],
      default: 'Quiet'
    },
    auroraAlertTriggered: { type: Boolean, default: false }
  },
  { timestamps: true }
);

spaceWeatherSchema.index({ timeTag: -1 });
spaceWeatherSchema.index({ kpIndex: -1, timeTag: -1 });

export const SpaceWeather = mongoose.model('SpaceWeather', spaceWeatherSchema);
