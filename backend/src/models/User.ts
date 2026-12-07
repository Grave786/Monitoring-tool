import mongoose, { Document, Schema, Types } from 'mongoose';
import bcrypt from 'bcryptjs';

export type BuiltInUserRole = 'admin' | 'manager' | 'hr' | 'bda' | 'employee';
export type UserRole = BuiltInUserRole | (string & {});

export interface IUser extends Document {
  organisationId: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  department?: string;
  designation?: string;
  status: 'active' | 'inactive' | 'suspended';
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
      required: true,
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
    passwordHash: {
      type: String,
      required: true,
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
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
      index: true,
    },
    lastLoginAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index guaranteeing uniqueness of email within each organization
UserSchema.index({ organisationId: 1, email: 1 }, { unique: true });

// Helper method to compare password
UserSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

export const User = mongoose.model<IUser>('User', UserSchema);
