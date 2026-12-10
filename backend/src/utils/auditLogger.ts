import { Request } from 'express';
import mongoose from 'mongoose';
import { AuditLog, AuditAction, AuditCategory, AuditSeverity } from '../models/AuditLog.js';
import { logger } from './logger.js';

export interface AuditLogParams {
  organisationId?: string | mongoose.Types.ObjectId;
  userId?: string | mongoose.Types.ObjectId;
  actorName?: string;
  actorEmail?: string;
  action: AuditAction;
  category: AuditCategory;
  severity?: AuditSeverity;
  resourceType: string;
  resourceId?: string;
  description: string;
  details?: Record<string, any>;
  req?: Request;
  ipAddress?: string;
  userAgent?: string;
}

export function extractClientIp(req?: Request): string {
  if (!req) return '127.0.0.1';
  if (req.ip) return req.ip;
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

export function extractUserAgent(req?: Request): string {
  if (!req) return 'Unknown';
  return (req.headers['user-agent'] as string) || 'Unknown';
}

export async function logAuditEvent(params: AuditLogParams): Promise<void> {
  try {
    const ipAddress = params.ipAddress || extractClientIp(params.req);
    const userAgent = params.userAgent || extractUserAgent(params.req);

    // Fall back to req user/org if not explicitly passed
    const orgId = params.organisationId || params.req?.organisationId;
    const userId = params.userId || params.req?.user?.userId;
    const isPlatformCategory = params.category === 'platform';

    if (!isPlatformCategory && (!orgId || !mongoose.Types.ObjectId.isValid(orgId.toString()))) {
      // Cannot log tenant audit if no org exists, record to Winston system log instead
      logger.info(`[Audit Fallback] ${params.action} (${params.category}) - ${params.description} [IP: ${ipAddress}]`);
      return;
    }

    const actorName = params.actorName || params.req?.user?.email?.split('@')[0] || 'System Actor';
    const actorEmail = params.actorEmail || params.req?.user?.email || undefined;

    await AuditLog.create({
      organisationId:
        orgId && mongoose.Types.ObjectId.isValid(orgId.toString())
          ? new mongoose.Types.ObjectId(orgId.toString())
          : null,
      userId: userId && mongoose.Types.ObjectId.isValid(userId.toString())
        ? new mongoose.Types.ObjectId(userId.toString())
        : undefined,
      actorName,
      actorEmail,
      action: params.action,
      category: params.category,
      severity: params.severity || 'info',
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      description: params.description,
      details: params.details || {},
      ipAddress,
      userAgent,
    });
  } catch (error) {
    logger.error('Failed to write audit log record', { error, action: params.action });
  }
}
