import mongoose, { Document, Schema, Types } from 'mongoose';

export type AppCategory =
  | 'development'
  | 'communication'
  | 'productivity'
  | 'browsing'
  | 'entertainment'
  | 'utilities'
  | 'other';

export interface IAppActivity extends Document {
  organisationId: Types.ObjectId;
  userId: Types.ObjectId;
  computerId?: Types.ObjectId;
  date: string; // "YYYY-MM-DD"
  appName: string;
  processName: string;
  windowTitle: string;
  activeDurationSeconds: number;
  category: AppCategory;
  isProductive: boolean;
  lastActiveAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AppActivitySchema = new Schema<IAppActivity>(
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
    appName: {
      type: String,
      required: true,
      trim: true,
    },
    processName: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    windowTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    activeDurationSeconds: {
      type: Number,
      default: 0,
    },
    category: {
      type: String,
      enum: [
        'development',
        'communication',
        'productivity',
        'browsing',
        'entertainment',
        'utilities',
        'other',
      ],
      default: 'other',
      index: true,
    },
    isProductive: {
      type: Boolean,
      default: true,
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

AppActivitySchema.index(
  { organisationId: 1, userId: 1, date: 1, processName: 1, windowTitle: 1 },
  { unique: true }
);

export const AppActivity = mongoose.model<IAppActivity>('AppActivity', AppActivitySchema);
