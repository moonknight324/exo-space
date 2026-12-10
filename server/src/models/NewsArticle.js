import mongoose from 'mongoose';

const newsArticleSchema = new mongoose.Schema(
  {
    externalId: { type: Number, required: true, unique: true },
    title: { type: String, required: true, trim: true },
    summary: { type: String },
    url: { type: String, required: true, trim: true },
    imageUrl: { type: String, trim: true },
    newsSite: { type: String, trim: true },
    publishedAt: { type: Date, required: true },
    linkedLaunchExternalIds: [{ type: String }],
    upvoteCount: { type: Number, default: 0 },
    commentCount: { type: Number, default: 0 }
  },
  { timestamps: true }
);

newsArticleSchema.index({ publishedAt: -1 });
newsArticleSchema.index({ title: 'text', summary: 'text' });

export const NewsArticle = mongoose.model('NewsArticle', newsArticleSchema);
