import mongoose, { Document, Schema, Types } from 'mongoose';

export const BUILT_IN_ROLES = ['admin', 'manager', 'hr', 'bda', 'employee'] as const;
export type BuiltInRole = (typeof BUILT_IN_ROLES)[number];
export type RoleMonitoringLevel = 'level_1' | 'level_2';

export interface IRole extends Document {
  organisationId: Types.ObjectId;
  name: string;
  normalizedName: string;
  monitoringLevel: RoleMonitoringLevel;
  createdBy?: Types.ObjectId;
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
      minlength: 2,
      maxlength: 50,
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
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

// Guarantee case-insensitive uniqueness of custom role names within each organisation
RoleSchema.index({ organisationId: 1, normalizedName: 1 }, { unique: true });

export const Role = mongoose.model<IRole>('Role', RoleSchema);
