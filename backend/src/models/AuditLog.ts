import mongoose, { Document, Schema, Types } from 'mongoose';

export type AuditAction =
  // Authentication Actions
  | 'AUTH_LOGIN_SUCCESS'
  | 'AUTH_LOGIN_FAILED'
  | 'AUTH_LOGOUT'
  | 'AUTH_TOKEN_REFRESHED'
  | 'AUTH_PASSWORD_CHANGED'
  | 'AUTH_PROFILE_UPDATED'
  // User Management
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'USER_DELETED'
  | 'USER_ROLE_CHANGED'
  | 'USER_STATUS_CHANGED'
  // Organisation & Policy
  | 'ORGANISATION_UPDATED'
  | 'MONITORING_POLICY_CHANGED'
  | 'POLICY_RETENTION_PURGE'
  // Agent & Device
  | 'DEVICE_PAIRED'
  | 'DEVICE_POLICY_CHANGED'
  | 'DEVICE_REVOKED'
  | 'AGENT_APP_STARTED'
  // Monitoring & Telemetry Data
  | 'SCREENSHOT_VIEWED'
  | 'SCREENSHOT_DELETED'
  | 'REPORT_EXPORTED'
  | 'ATTENDANCE_EXPORTED'
  // Security & Compliance
  | 'SECURITY_RATE_LIMIT_EXCEEDED'
  | 'SECURITY_TENANT_VIOLATION'
  | 'SECURITY_UNAUTHORIZED_ACCESS';

export type AuditCategory =
  | 'authentication'
  | 'user_management'
  | 'policy'
  | 'device'
  | 'monitoring'
  | 'security';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface IAuditLog extends Document {
  organisationId: Types.ObjectId;
  userId?: Types.ObjectId;
  actorName: string;
  actorEmail?: string;
  action: AuditAction;
  category: AuditCategory;
  severity: AuditSeverity;
  resourceType: string;
  resourceId?: string;
  description: string;
  details?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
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
      index: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    actorEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 120,
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: ['authentication', 'user_management', 'policy', 'device', 'monitoring', 'security'],
      required: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['info', 'warning', 'critical'],
      default: 'info',
      index: true,
    },
    resourceType: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    resourceId: {
      type: String,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    details: {
      type: Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      trim: true,
    },
    userAgent: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// High performance compound indexes for audit filtering & compliance querying
AuditLogSchema.index({ organisationId: 1, createdAt: -1 });
AuditLogSchema.index({ organisationId: 1, category: 1, createdAt: -1 });
AuditLogSchema.index({ organisationId: 1, severity: 1, createdAt: -1 });
AuditLogSchema.index({ organisationId: 1, action: 1, createdAt: -1 });

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
