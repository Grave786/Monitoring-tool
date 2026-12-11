import mongoose, { Document, Schema, Types } from 'mongoose';
import bcrypt from 'bcryptjs';

export interface IEmployee extends Document {
  emp_id: string;
  first_name?: string;
  last_name?: string;
  name?: string;
  email: string;
  password: string;
  phone?: string;
  org_id: string;
  dept_id?: Types.ObjectId;
  role_id?: Types.ObjectId;
  additional_permissions?: string[];
  blocked_permissions?: string[];
  manager_id?: string | Types.ObjectId;
  status: string;
  address?: string;
  salary?: number;
  deductions?: unknown[];
  JoiningDate?: Date;
  attendance?: unknown[];
  avatar?: string;
  lastLoginAt?: Date;
  created_at?: Date;
  updated_at?: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const EmployeeSchema = new Schema<IEmployee>(
  {
    emp_id: { type: String, required: true, trim: true, index: true },
    first_name: { type: String, trim: true },
    last_name: { type: String, trim: true },
    name: { type: String, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    password: { type: String, required: true },
    phone: { type: String, trim: true },
    org_id: { type: String, required: true, trim: true, index: true },
    dept_id: { type: Schema.Types.ObjectId, ref: 'Department' },
    role_id: { type: Schema.Types.ObjectId, ref: 'Role' },
    additional_permissions: { type: [String], default: [] },
    blocked_permissions: { type: [String], default: [] },
    manager_id: { type: Schema.Types.Mixed },
    status: { type: String, default: 'Active', trim: true, index: true },
    address: { type: String },
    salary: { type: Number },
    deductions: { type: [Schema.Types.Mixed], default: [] },
    JoiningDate: { type: Date },
    attendance: { type: [Schema.Types.Mixed], default: [] },
    avatar: { type: String },
    lastLoginAt: { type: Date },
    created_at: { type: Date },
    updated_at: { type: Date },
  },
  {
    collection: 'employees',
    strict: false,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.password;
        delete ret.passwordHash;
        delete ret.previewPassword;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.password;
        delete ret.passwordHash;
        delete ret.previewPassword;
        return ret;
      },
    },
  }
);

const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$.{53}$/;

EmployeeSchema.pre('save', async function () {
  if (this.isModified('password') && this.password && !BCRYPT_HASH_RE.test(this.password)) {
    this.password = await bcrypt.hash(this.password, 10);
  }
});

EmployeeSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  if (!this.password) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

export const Employee = mongoose.model<IEmployee>('Employee', EmployeeSchema);
