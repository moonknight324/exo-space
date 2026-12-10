import mongoose from 'mongoose';

const syncLogSchema = new mongoose.Schema(
  {
    jobName: { type: String, required: true, trim: true },
    status: { type: String, enum: ['success', 'failed', 'skipped'], required: true },
    recordsProcessed: { type: Number, default: 0 },
    durationMs: { type: Number, required: true },
    errorMessage: { type: String, default: null },
    triggeredBy: { type: String, enum: ['cron', 'admin_manual'], default: 'cron' }
  },
  { timestamps: true }
);

syncLogSchema.index({ jobName: 1, createdAt: -1 });

export const SyncLog = mongoose.model('SyncLog', syncLogSchema);
