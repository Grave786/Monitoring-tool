import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IOrganisationSettings {
  defaultMonitoringLevel: 'level_1' | 'level_2';
  screenshotIntervalSeconds: number;
  dataRetentionDays: number;
  idleThresholdSeconds: number;
  idleAlertExtraMinutes?: number;
  idleAlertRecipientIds?: (Types.ObjectId | string)[];
  shiftStart: string;  // 24-hour HH:mm IST, e.g. "10:00"
  shiftEnd: string;    // 24-hour HH:mm IST, e.g. "19:00"
  lateAfter: string;   // 24-hour HH:mm IST, e.g. "10:10"
  earlyBefore: string; // 24-hour HH:mm IST, e.g. "18:55"
  lunchEnabled?: boolean;
  lunchStart?: string; // 24-hour HH:mm IST, e.g. "13:00"
  lunchEnd?: string;   // 24-hour HH:mm IST, e.g. "14:00"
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
  org_name: string;
  location?: string;
  org_type?: string;
  admin_id?: Types.ObjectId;
  org_id: string;
  created_at?: Date;
  updated_at?: Date;
  // Compatibility fields present on newer/seeded documents
  name?: string;
  slug?: string;
  domain?: string;
  plan: 'starter' | 'business' | 'enterprise';
  status?: 'active' | 'suspended' | 'trial';
  limits: IOrganisationLimits;
  settings: IOrganisationSettings;
  createdAt?: Date;
  updatedAt?: Date;
}

const OrganisationSchema = new Schema<IOrganisation>(
  {
    org_name: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    location: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    org_type: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    admin_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    org_id: {
      type: String,
      trim: true,
      index: true,
    },
    created_at: {
      type: Date,
    },
    updated_at: {
      type: Date,
    },
    name: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    slug: {
      type: String,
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
      idleAlertExtraMinutes: {
        type: Number,
        default: 10,
      },
      idleAlertRecipientIds: {
        type: [Schema.Types.ObjectId],
        ref: 'User',
        default: [],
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
      lunchEnabled: {
        type: Boolean,
        default: false,
      },
      lunchStart: {
        type: String,
        default: '13:00',
      },
      lunchEnd: {
        type: String,
        default: '14:00',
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
    collection: 'organisations',
    timestamps: true,
  }
);

export interface NormalizedOrganisation {
  id: string;
  org_id: string;
  org_name: string;
  location: string;
  org_type: string;
  admin_id: string | null;
  created_at: Date | null;
  updated_at: Date | null;
  name: string;
  slug: string;
  domain: string;
  plan: 'starter' | 'business' | 'enterprise';
  status: 'active' | 'suspended' | 'trial';
  limits: IOrganisationLimits;
  settings: IOrganisationSettings;
}

export function normalizeOrganisationDoc(org: any): NormalizedOrganisation {
  const orgName = org?.org_name || org?.name || 'Unnamed Organisation';
  const orgId = org?.org_id || org?.slug || String(org?._id || '');
  const resolvedStatus: 'active' | 'suspended' | 'trial' =
    org?.status === 'suspended' ? 'suspended' : org?.status === 'trial' ? 'trial' : 'active';
  const rawSettings = org?.settings || {};

  return {
    id: String(org?._id || ''),
    org_id: orgId,
    org_name: orgName,
    location: org?.location || '',
    org_type: org?.org_type || '',
    admin_id: org?.admin_id ? String(org.admin_id) : null,
    created_at: org?.created_at || org?.createdAt || null,
    updated_at: org?.updated_at || org?.updatedAt || null,
    name: orgName,
    slug: org?.slug || orgId,
    domain: org?.domain || '',
    plan: org?.plan || 'starter',
    status: resolvedStatus,
    limits: {
      maxUsers: org?.limits?.maxUsers ?? 50,
      maxDevices: org?.limits?.maxDevices ?? 50,
    },
    settings: {
      defaultMonitoringLevel: rawSettings.defaultMonitoringLevel || 'level_1',
      screenshotIntervalSeconds: rawSettings.screenshotIntervalSeconds ?? 300,
      dataRetentionDays: rawSettings.dataRetentionDays ?? 90,
      idleThresholdSeconds: rawSettings.idleThresholdSeconds ?? 180,
      idleAlertExtraMinutes: rawSettings.idleAlertExtraMinutes ?? 10,
      idleAlertRecipientIds: Array.isArray(rawSettings.idleAlertRecipientIds)
        ? rawSettings.idleAlertRecipientIds.map((id: any) => String(id))
        : [],
      shiftStart: rawSettings.shiftStart || '10:00',
      shiftEnd: rawSettings.shiftEnd || '19:00',
      lateAfter: rawSettings.lateAfter || '10:10',
      earlyBefore: rawSettings.earlyBefore || '18:55',
      lunchEnabled: Boolean(rawSettings.lunchEnabled),
      lunchStart: rawSettings.lunchStart || '13:00',
      lunchEnd: rawSettings.lunchEnd || '14:00',
      managerScope: rawSettings.managerScope || 'team',
      workHours: {
        startTime: rawSettings.workHours?.startTime || '09:00',
        endTime: rawSettings.workHours?.endTime || '18:00',
        timezone: rawSettings.workHours?.timezone || 'UTC',
      },
    },
  };
}

export const Organisation = mongoose.model<IOrganisation>('Organisation', OrganisationSchema);
