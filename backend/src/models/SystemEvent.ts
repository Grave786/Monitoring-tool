import mongoose, { Document, Schema, Types } from 'mongoose';

export type SystemEventType =
  | 'startup'
  | 'shutdown'
  | 'lock'
  | 'unlock'
  | 'sleep'
  | 'wake'
  | 'power_plugged'
  | 'power_unplugged'
  | 'battery_low';

export interface ISystemEventDetails {
  batteryPercent?: number;
  isPlugged?: boolean;
  powerSource?: 'AC' | 'Battery';
  bootTime?: Date;
  uptimeSeconds?: number;
  notes?: string;
}

export interface ISystemEvent extends Document {
  organisationId: Types.ObjectId;
  computerId: Types.ObjectId;
  userId?: Types.ObjectId;
  eventType: SystemEventType;
  eventTimestamp: Date;
  details: ISystemEventDetails;
  createdAt: Date;
  updatedAt: Date;
}

const SystemEventSchema = new Schema<ISystemEvent>(
  {
    organisationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organisation',
      required: true,
      index: true,
    },
    computerId: {
      type: Schema.Types.ObjectId,
      ref: 'Computer',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    eventType: {
      type: String,
      enum: [
        'startup',
        'shutdown',
        'lock',
        'unlock',
        'sleep',
        'wake',
        'power_plugged',
        'power_unplugged',
        'battery_low',
      ],
      required: true,
      index: true,
    },
    eventTimestamp: {
      type: Date,
      required: true,
      index: true,
    },
    details: {
      batteryPercent: { type: Number },
      isPlugged: { type: Boolean },
      powerSource: { type: String, enum: ['AC', 'Battery'] },
      bootTime: { type: Date },
      uptimeSeconds: { type: Number },
      notes: { type: String },
    },
  },
  {
    timestamps: true,
  }
);

SystemEventSchema.index({ organisationId: 1, eventTimestamp: -1 });

export const SystemEvent = mongoose.model<ISystemEvent>('SystemEvent', SystemEventSchema);
