import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IScreenshot extends Document {
  organisationId: Types.ObjectId;
  userId: Types.ObjectId;
  computerId?: Types.ObjectId;
  date: string; // "YYYY-MM-DD"
  timestamp: Date;
  filePath: string; // DigitalOcean Spaces object key or legacy relative path on disk
  publicUrl?: string; // Full HTTPS URL for public-read Spaces objects
  storageProvider?: 'spaces' | 'local';
  mimeType: string; // 'image/webp' | 'image/jpeg'
  fileSizeBytes: number;
  width: number;
  height: number;
  activeWindow: string;
  activeProcess: string;
  monitoringLevel: 'level_1' | 'level_2';
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ScreenshotSchema = new Schema<IScreenshot>(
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
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    publicUrl: {
      type: String,
      trim: true,
    },
    storageProvider: {
      type: String,
      enum: ['spaces', 'local'],
      default: 'local',
    },
    mimeType: {
      type: String,
      default: 'image/webp',
    },
    fileSizeBytes: {
      type: Number,
      required: true,
      min: 0,
    },
    width: {
      type: Number,
      default: 1920,
    },
    height: {
      type: Number,
      default: 1080,
    },
    activeWindow: {
      type: String,
      default: 'Desktop Session',
      trim: true,
      maxlength: 500,
    },
    activeProcess: {
      type: String,
      default: 'explorer.exe',
      trim: true,
    },
    monitoringLevel: {
      type: String,
      enum: ['level_1', 'level_2'],
      default: 'level_2',
    },
    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for fast tenant-scoped timeline queries
ScreenshotSchema.index(
  { organisationId: 1, userId: 1, timestamp: -1 }
);
ScreenshotSchema.index(
  { organisationId: 1, date: 1, timestamp: -1 }
);

export const Screenshot = mongoose.model<IScreenshot>('Screenshot', ScreenshotSchema);
