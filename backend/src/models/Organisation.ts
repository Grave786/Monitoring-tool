import mongoose, { Document, Schema } from 'mongoose';

export interface IOrganisationSettings {
  defaultMonitoringLevel: 'level_1' | 'level_2';
  screenshotIntervalSeconds: number;
  dataRetentionDays: number;
  idleThresholdSeconds: number;
  shiftStart: string;  // 24-hour HH:mm IST, e.g. "10:00"
  shiftEnd: string;    // 24-hour HH:mm IST, e.g. "19:00"
  lateAfter: string;   // 24-hour HH:mm IST, e.g. "10:10"
  earlyBefore: string; // 24-hour HH:mm IST, e.g. "18:55"
  managerScope?: 'team' | 'all';
  workHours: {
    startTime: string; // e.g. "09:00"
    endTime: string;   // e.g. "18:00"
    timezone: string;  // e.g. "UTC"
  };
}

export interface IOrganisationLimits {
  maxUsers: number;
  maxDevices: number;
}

export interface IOrganisation extends Document {
  name: string;
  slug: string;
  domain?: string;
  plan: 'starter' | 'business' | 'enterprise';
  status: 'active' | 'suspended' | 'trial';
  limits: IOrganisationLimits;
  settings: IOrganisationSettings;
  createdAt: Date;
  updatedAt: Date;
}

const OrganisationSchema = new Schema<IOrganisation>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    domain: {
      type: String,
      trim: true,
      lowercase: true,
    },
    plan: {
      type: String,
      enum: ['starter', 'business', 'enterprise'],
      default: 'starter',
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'trial'],
      default: 'active',
      index: true,
    },
    limits: {
      maxUsers: {
        type: Number,
        default: 50,
        min: 1,
      },
      maxDevices: {
        type: Number,
        default: 50,
        min: 1,
      },
    },
    settings: {
      defaultMonitoringLevel: {
        type: String,
        enum: ['level_1', 'level_2'],
        default: 'level_1',
      },
      screenshotIntervalSeconds: {
        type: Number,
        default: 300, // 5 minutes
      },
      dataRetentionDays: {
        type: Number,
        default: 90,
      },
      idleThresholdSeconds: {
        type: Number,
        default: 180, // 3 minutes
      },
      shiftStart: {
        type: String,
        default: '10:00',
      },
      shiftEnd: {
        type: String,
        default: '19:00',
      },
      lateAfter: {
        type: String,
        default: '10:10',
      },
      earlyBefore: {
        type: String,
        default: '18:55',
      },
      managerScope: {
        type: String,
        enum: ['team', 'all'],
        default: 'team',
      },
      workHours: {
        startTime: { type: String, default: '09:00' },
        endTime: { type: String, default: '18:00' },
        timezone: { type: String, default: 'UTC' },
      },
    },
  },
  {
    timestamps: true,
  }
);

export const Organisation = mongoose.model<IOrganisation>('Organisation', OrganisationSchema);
