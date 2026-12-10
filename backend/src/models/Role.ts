import mongoose, { Document, Schema, Types } from 'mongoose';
import { TENANT_BUILT_IN_ROLES, BuiltInTenantRole } from '../config/roles.js';
import { DEFAULT_CUSTOM_ROLE_PERMISSIONS } from '../config/permissions.js';

export const BUILT_IN_ROLES = TENANT_BUILT_IN_ROLES;
export type BuiltInRole = BuiltInTenantRole;
export type RoleMonitoringLevel = 'level_1' | 'level_2';

export interface IRole extends Document {
  organisationId: Types.ObjectId;
  name: string;
  normalizedName: string;
  monitoringLevel: RoleMonitoringLevel;
  permissions: string[];
  createdBy?: Types.ObjectId;
  // Legacy fields preserved without modification
  role_id?: string;
  role_name?: string;
  org_id?: string;
  CrmPermissions?: unknown[];
  vacancies?: unknown[];
  created_at?: Date;
  updated_at?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RoleSchema = new Schema<IRole>(
  {
    organisationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organisation',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    normalizedName: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    monitoringLevel: {
      type: String,
      enum: ['level_1', 'level_2'],
      required: true,
      default: 'level_2',
    },
    permissions: {
      type: [String],
      default: () => [...DEFAULT_CUSTOM_ROLE_PERMISSIONS],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    role_id: { type: String, trim: true },
    role_name: { type: String, trim: true },
    org_id: { type: String, trim: true },
    CrmPermissions: { type: [Schema.Types.Mixed], default: undefined },
    vacancies: { type: [Schema.Types.Mixed], default: undefined },
    created_at: { type: Date },
    updated_at: { type: Date },
  },
  {
    collection: 'roles',
    timestamps: true,
    strict: false,
  }
);

// Guarantee case-insensitive uniqueness of custom role names within each organisation
RoleSchema.index({ organisationId: 1, normalizedName: 1 }, { unique: true });

export const Role = mongoose.model<IRole>('Role', RoleSchema);
