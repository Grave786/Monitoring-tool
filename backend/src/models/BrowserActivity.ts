import mongoose, { Document, Schema, Types } from 'mongoose';

export type BrowserCategory =
  | 'productivity'
  | 'communication'
  | 'browsing'
  | 'entertainment'
  | 'utilities'
  | 'other';

export type SupportedBrowser =
  | 'Google Chrome'
  | 'Microsoft Edge'
  | 'Mozilla Firefox'
  | 'Brave'
  | 'Other';

export interface IBrowserActivity extends Document {
  organisationId: Types.ObjectId;
  userId: Types.ObjectId;
  computerId?: Types.ObjectId;
  date: string; // "YYYY-MM-DD"
  browserName: SupportedBrowser;
  domain: string; // e.g. "github.com", "stackoverflow.com"
  pageTitle: string; // e.g. "Pull Request #42 · GitHub"
  category: BrowserCategory;
  isProductive: boolean;
  activeDurationSeconds: number;
  visitCount: number;
  lastActiveAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const BrowserActivitySchema = new Schema<IBrowserActivity>(
  {
    organisationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organisation',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    computerId: {
      type: Schema.Types.ObjectId,
      ref: 'Computer',
      index: true,
    },
    date: {
      type: String,
      required: true,
      index: true,
    },
    browserName: {
      type: String,
      enum: ['Google Chrome', 'Microsoft Edge', 'Mozilla Firefox', 'Brave', 'Other'],
      default: 'Google Chrome',
      index: true,
    },
    domain: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    pageTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    category: {
      type: String,
      enum: [
        'productivity',
        'communication',
        'browsing',
        'entertainment',
        'utilities',
        'other',
      ],
      default: 'browsing',
      index: true,
    },
    isProductive: {
      type: Boolean,
      default: true,
    },
    activeDurationSeconds: {
      type: Number,
      default: 0,
      min: 0,
    },
    visitCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Unique compound index per org, user, date, browser, and domain for fast upsert and aggregation
BrowserActivitySchema.index(
  { organisationId: 1, userId: 1, date: 1, browserName: 1, domain: 1 },
  { unique: true }
);

BrowserActivitySchema.index(
  { organisationId: 1, date: 1, category: 1 }
);

export const BrowserActivity = mongoose.model<IBrowserActivity>('BrowserActivity', BrowserActivitySchema);
