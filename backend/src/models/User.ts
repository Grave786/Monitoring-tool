import mongoose, { Document, Schema, Types } from 'mongoose';
import bcrypt from 'bcryptjs';
import { BuiltInUserRole, PLATFORM_ROLE, UserRole } from '../config/roles.js';

export type { BuiltInUserRole, UserRole };

export interface IUser extends Document {
  organisationId: Types.ObjectId | null;
  name: string;
  email: string;
  emp_id?: string;
  passwordHash?: string;
  authSource: 'local' | 'hrms';
  hrmsEmployeeId?: Types.ObjectId | null;
  role: UserRole;
  department?: string;
  designation?: string;
  managerId?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  mustChangePassword?: boolean;
  passwordChangedAt?: Date;
  isActive?: boolean;
  status: 'active' | 'inactive' | 'suspended' | 'pending' | 'approved';
  lastLoginAt?: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    organisationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organisation',
      default: null,
      required: [
        function (this: IUser) {
          return this.role !== PLATFORM_ROLE;
        },
        'organisationId is required for non-platform users.',
      ],
      validate: {
        validator: function (this: IUser, val: Types.ObjectId | null | undefined) {
          if (this.role === PLATFORM_ROLE) {
            return val === null || val === undefined;
          }
          return val !== null && val !== undefined;
        },
        message: 'super_admin must have null organisationId; tenant users must have an organisationId.',
      },
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 120,
    },
    emp_id: {
      type: String,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: function (this: IUser) {
        return this.authSource !== 'hrms';
      },
    },
    authSource: {
      type: String,
      enum: ['local', 'hrms'],
      default: 'local',
      index: true,
    },
    hrmsEmployeeId: {
      type: Schema.Types.ObjectId,
      default: null,
      index: true,
    },
    role: {
      type: String,
      default: 'employee',
      trim: true,
      index: true,
    },
    department: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    designation: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    managerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    passwordChangedAt: {
      type: Date,
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended', 'pending', 'approved'],
      default: 'active',
      index: true,
    },
    isActive: {
      type: Boolean,
    },
    lastLoginAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.passwordHash;
        delete ret.password;
        delete ret.previewPassword;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.passwordHash;
        delete ret.password;
        delete ret.previewPassword;
        return ret;
      },
    },
  }
);

// Compound index guaranteeing uniqueness of email within each organization
UserSchema.index({ organisationId: 1, email: 1 }, { unique: true });

const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$.{53}$/;

UserSchema.pre('save', async function () {
  if (this.isModified('passwordHash') && this.passwordHash && !BCRYPT_HASH_RE.test(this.passwordHash)) {
    this.passwordHash = await bcrypt.hash(this.passwordHash, 10);
  }
});

// Helper method to compare password
UserSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  if (!this.passwordHash) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

export const User = mongoose.model<IUser>('User', UserSchema);
