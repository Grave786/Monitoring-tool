import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requireRoles } from '../middlewares/rbac.middleware.js';
import { logger } from '../utils/logger.js';

export const auditLogRouter = Router();

// Apply auth and tenant guards across all audit log routes
auditLogRouter.use(authenticateUser);
auditLogRouter.use(tenantGuard);
auditLogRouter.use(requireRoles('admin', 'hr'));

// --------------------------------------------------------------------------
// GET /api/v1/audit-logs
// Returns paginated and filtered audit log entries with severity summaries
// --------------------------------------------------------------------------
auditLogRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.organisationId!);
    const category = req.query.category as string | undefined;
    const severity = req.query.severity as string | undefined;
    const action = req.query.action as string | undefined;
    const search = req.query.search as string | undefined;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    const filter: any = { organisationId: orgId };

    if (category && category !== 'all') {
      filter.category = category;
    }
    if (severity && severity !== 'all') {
      filter.severity = severity;
    }
    if (action && action !== 'all') {
      filter.action = action;
    }

    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) {
        filter.createdAt.$gte = new Date(`${startDate}T00:00:00.000Z`);
      }
      if (endDate) {
        filter.createdAt.$lte = new Date(`${endDate}T23:59:59.999Z`);
      }
    }

    if (search && search.trim()) {
      const term = search.trim();
      filter.$or = [
        { actorName: { $regex: term, $options: 'i' } },
        { actorEmail: { $regex: term, $options: 'i' } },
        { description: { $regex: term, $options: 'i' } },
        { resourceType: { $regex: term, $options: 'i' } },
        { ipAddress: { $regex: term, $options: 'i' } },
      ];
    }

    // Execute query and count
    const [total, logs, severityCounts] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.aggregate([
        { $match: { organisationId: orgId } },
        {
          $group: {
            _id: '$severity',
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const stats = {
      totalAllTime: 0,
      info: 0,
      warning: 0,
      critical: 0,
    };
    severityCounts.forEach((s) => {
      if (s._id === 'info') stats.info = s.count;
      if (s._id === 'warning') stats.warning = s.count;
      if (s._id === 'critical') stats.critical = s.count;
      stats.totalAllTime += s.count;
    });

    res.json({
      success: true,
      data: logs.map((log) => ({
        id: log._id.toString(),
        actorName: log.actorName,
        actorEmail: log.actorEmail,
        action: log.action,
        category: log.category,
        severity: log.severity,
        resourceType: log.resourceType,
        resourceId: log.resourceId,
        description: log.description,
        details: log.details,
        ipAddress: log.ipAddress || '—',
        userAgent: log.userAgent || '—',
        createdAt: log.createdAt,
      })),
      stats,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    logger.error('Failed to retrieve audit log entries', { error });
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve audit logs.',
      errorCode: 'AUDIT_LOG_FETCH_ERROR',
    });
  }
});

// --------------------------------------------------------------------------
// GET /api/v1/audit-logs/export/csv
// Exports audit logs for regulatory and enterprise compliance
// --------------------------------------------------------------------------
auditLogRouter.get('/export/csv', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.organisationId!);
    const category = req.query.category as string | undefined;
    const severity = req.query.severity as string | undefined;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;

    const filter: any = { organisationId: orgId };
    if (category && category !== 'all') filter.category = category;
    if (severity && severity !== 'all') filter.severity = severity;

    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) filter.createdAt.$gte = new Date(`${startDate}T00:00:00.000Z`);
      if (endDate) filter.createdAt.$lte = new Date(`${endDate}T23:59:59.999Z`);
    }

    const records = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean();

    const escapeCsv = (str: any): string => {
      if (str === null || str === undefined) return '""';
      const val = String(str).replace(/"/g, '""');
      return `"${val}"`;
    };

    let csv = '\uFEFF'; // UTF-8 BOM
    csv += [
      'Timestamp (UTC)',
      'Actor Name',
      'Actor Email',
      'Action Code',
      'Category',
      'Severity',
      'Resource Type',
      'Resource ID',
      'Description',
      'IP Address',
    ].join(',') + '\n';

    for (const r of records) {
      csv += [
        escapeCsv(r.createdAt.toISOString()),
        escapeCsv(r.actorName),
        escapeCsv(r.actorEmail || 'N/A'),
        escapeCsv(r.action),
        escapeCsv(r.category),
        escapeCsv(r.severity.toUpperCase()),
        escapeCsv(r.resourceType),
        escapeCsv(r.resourceId || '—'),
        escapeCsv(r.description),
        escapeCsv(r.ipAddress || '—'),
      ].join(',') + '\n';
    }

    const filename = `audit-logs-export-${new Date().toISOString().split('T')[0]}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csv);
  } catch (error) {
    logger.error('Failed to export audit logs CSV', { error });
    res.status(500).json({
      success: false,
      message: 'Failed to generate audit log CSV export.',
      errorCode: 'AUDIT_EXPORT_ERROR',
    });
  }
});
