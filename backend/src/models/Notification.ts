import mongoose, { Document, Schema, Types } from 'mongoose';

export type NotificationType = 'EXTENDED_IDLE';

export interface INotification extends Document {
  organisationId: Types.ObjectId;
  recipientUserId: Types.ObjectId;
  type: NotificationType;
  employeeId: Types.ObjectId;
  employeeName: string;
  idleMinutes: number;
  message: string;
  createdAt: Date;
  readAt: Date | null;
  dismissedAt: Date | null;
  dedupeKey: string;
}

const NotificationSchema = new Schema<INotification>(
  {
    organisationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organisation',
      required: true,
      index: true,
    },
    recipientUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: ['EXTENDED_IDLE'],
      default: 'EXTENDED_IDLE',
      required: true,
    },
    employeeId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    employeeName: {
      type: String,
      required: true,
      trim: true,
    },
    idleMinutes: {
      type: Number,
      required: true,
      min: 0,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    readAt: {
      type: Date,
      default: null,
    },
    dismissedAt: {
      type: Date,
      default: null,
    },
    dedupeKey: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    collection: 'notifications',
  }
);

NotificationSchema.index({ recipientUserId: 1, dismissedAt: 1, readAt: 1, createdAt: -1 });
NotificationSchema.index({ recipientUserId: 1, dedupeKey: 1 }, { unique: true });
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);
