import mongoose, { Document, Schema, Types } from 'mongoose';

export type MonitoringLevel = 'level_1' | 'level_2';

export interface IHeartbeatData {
  cpuPercent?: number;
  memoryPercent?: number;
  diskPercent?: number;
  activeWindow?: string;
  activeProcess?: string;
  uptimeSeconds?: number;
  ipAddress?: string;
}

export interface IComputer extends Document {
  organisationId: Types.ObjectId;
  assignedUserId?: Types.ObjectId;
  computerName: string;
  machineGuid: string;
  osPlatform: string;
  osVersion: string;
  agentVersion: string;
  deviceToken: string;
  pairingCode?: string;
  pairingCodeExpiresAt?: Date;
  status: 'active' | 'pending_approval' | 'revoked' | 'offline';
  monitoringLevel: MonitoringLevel;
  sessionState?: 'unlocked' | 'locked' | 'sleeping' | 'shutdown';
  powerStatus?: {
    batteryPercent?: number;
    isPlugged?: boolean;
    powerSource?: 'AC' | 'Battery';
  };
  lastHeartbeatAt?: Date;
  lastHeartbeatData?: IHeartbeatData;
  createdAt: Date;
  updatedAt: Date;
}

const ComputerSchema = new Schema<IComputer>(
  {
    organisationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organisation',
      required: true,
      index: true,
    },
    assignedUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    computerName: {
      type: String,
      required: true,
      trim: true,
    },
    machineGuid: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    osPlatform: {
      type: String,
      default: 'Windows',
    },
    osVersion: {
      type: String,
      default: 'Unknown',
    },
    agentVersion: {
      type: String,
      default: '1.0.0',
    },
    deviceToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    pairingCode: {
      type: String,
      index: true,
    },
    pairingCodeExpiresAt: {
      type: Date,
    },
    status: {
      type: String,
      enum: ['active', 'pending_approval', 'revoked', 'offline'],
      default: 'active',
      index: true,
    },
    monitoringLevel: {
      type: String,
      enum: ['level_1', 'level_2'],
      default: 'level_1',
    },
    sessionState: {
      type: String,
      enum: ['unlocked', 'locked', 'sleeping', 'shutdown'],
      default: 'unlocked',
    },
    powerStatus: {
      batteryPercent: { type: Number },
      isPlugged: { type: Boolean },
      powerSource: { type: String, enum: ['AC', 'Battery'] },
    },
    lastHeartbeatAt: {
      type: Date,
      index: true,
    },
    lastHeartbeatData: {
      cpuPercent: { type: Number },
      memoryPercent: { type: Number },
      diskPercent: { type: Number },
      activeWindow: { type: String },
      activeProcess: { type: String },
      uptimeSeconds: { type: Number },
      ipAddress: { type: String },
    },
  },
  {
    timestamps: true,
  }
);

ComputerSchema.index({ organisationId: 1, machineGuid: 1 }, { unique: true });

export const Computer = mongoose.model<IComputer>('Computer', ComputerSchema);
