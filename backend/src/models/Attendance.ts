import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IAttendance extends Document {
  organisationId: Types.ObjectId;
  userId: Types.ObjectId;
  computerId?: Types.ObjectId;
  date: string; // "YYYY-MM-DD"
  clockIn: Date;
  clockOut: Date;
  totalActiveSeconds: number;
  totalIdleSeconds: number;
  totalWorkSeconds: number;
  productivityScore: number; // 0 to 100 percentage
  isCurrentlyActive: boolean;
  idleEpisodeStartedAt?: Date | null;
  idleEpisodeAlertSent?: boolean;
  status: 'present' | 'half_day' | 'absent' | 'on_break';
  lastSyncAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceSchema = new Schema<IAttendance>(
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
      index: true, // "YYYY-MM-DD"
    },
    clockIn: {
      type: Date,
      required: true,
    },
    clockOut: {
      type: Date,
      required: true,
    },
    totalActiveSeconds: {
      type: Number,
      default: 0,
    },
    totalIdleSeconds: {
      type: Number,
      default: 0,
    },
    totalWorkSeconds: {
      type: Number,
      default: 0,
    },
    productivityScore: {
      type: Number,
      default: 100, // percentage active
    },
    isCurrentlyActive: {
      type: Boolean,
      default: true,
    },
    idleEpisodeStartedAt: {
      type: Date,
      default: null,
    },
    idleEpisodeAlertSent: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['present', 'half_day', 'absent', 'on_break'],
      default: 'present',
      index: true,
    },
    lastSyncAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// One attendance record per employee per day within an organisation
AttendanceSchema.index({ organisationId: 1, userId: 1, date: 1 }, { unique: true });

export const Attendance = mongoose.model<IAttendance>('Attendance', AttendanceSchema);
