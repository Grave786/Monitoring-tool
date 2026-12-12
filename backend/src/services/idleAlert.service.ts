import mongoose, { Types } from 'mongoose';
import { Attendance, IAttendance } from '../models/Attendance.js';
import { Computer } from '../models/Computer.js';
import { Notification } from '../models/Notification.js';
import { Organisation } from '../models/Organisation.js';
import { getOrganisationMembers } from '../utils/orgMembers.js';
import {
  getIstDateString,
  getIstHoursAndMinutes,
  getServerNow,
  isInLunchWindow,
} from '../utils/istTime.js';
import { logger } from '../utils/logger.js';

const HEARTBEAT_FRESHNESS_MS = 5 * 60 * 1000;
const EVALUATOR_INTERVAL_MS = 60 * 1000;

let idleAlertTimer: NodeJS.Timeout | null = null;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatIstClock12h(date: Date): string {
  return (
    date.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}

interface EvaluationStats {
  checked: number;
  alerted: number;
  skippedClockedOutOrActive: number;
  skippedOutsideShift: number;
  skippedStaleHeartbeat: number;
  skippedNotIdleLongEnough: number;
  skippedAlreadyAlerted: number;
  skippedNoRecipients: number;
  skippedLunchBreak: number;
  errors: number;
}

function emptyStats(): EvaluationStats {
  return {
    checked: 0,
    alerted: 0,
    skippedClockedOutOrActive: 0,
    skippedOutsideShift: 0,
    skippedStaleHeartbeat: 0,
    skippedNotIdleLongEnough: 0,
    skippedAlreadyAlerted: 0,
    skippedNoRecipients: 0,
    skippedLunchBreak: 0,
    errors: 0,
  };
}

async function resolveSameOrgRecipients(
  orgId: Types.ObjectId,
  configuredIds: unknown[],
  idleEmployeeId: string
): Promise<Types.ObjectId[]> {
  const members = await getOrganisationMembers(orgId, { status: 'active' });
  const activeMemberIds = new Set(members.map((m) => m.id));

  const recipientSet = new Set<string>();

  // (a) Configured recipient IDs that belong to this same organisation and are active
  if (Array.isArray(configuredIds)) {
    for (const rawId of configuredIds) {
      const idStr = String(rawId || '').trim();
      if (idStr && activeMemberIds.has(idStr) && idStr !== idleEmployeeId) {
        recipientSet.add(idStr);
      }
    }
  }

  // (b) Every active admin of the same organisation
  for (const m of members) {
    if (m.role.trim().toLowerCase() === 'admin' && m.isActive && m.id !== idleEmployeeId) {
      recipientSet.add(m.id);
    }
  }

  return Array.from(recipientSet)
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));
}

async function evaluateAttendanceRecord(
  record: IAttendance,
  orgDoc: any,
  now: Date,
  stats: EvaluationStats
): Promise<void> {
  stats.checked += 1;

  if (record.isCurrentlyActive || !record.idleEpisodeStartedAt) {
    stats.skippedClockedOutOrActive += 1;
    return;
  }

  if (record.idleEpisodeAlertSent) {
    stats.skippedAlreadyAlerted += 1;
    return;
  }

  const orgSettings = orgDoc?.settings || {};
  const shiftStart = orgSettings.shiftStart || '10:00';
  const shiftEnd = orgSettings.shiftEnd || '19:00';
  const { hours, minutes } = getIstHoursAndMinutes(now);
  const nowMinutes = hours * 60 + minutes;

  if (nowMinutes < toMinutes(shiftStart) || nowMinutes > toMinutes(shiftEnd)) {
    stats.skippedOutsideShift += 1;
    return;
  }

  if (isInLunchWindow(orgSettings, now)) {
    stats.skippedLunchBreak += 1;
    return;
  }

  const fiveMinutesAgo = new Date(now.getTime() - HEARTBEAT_FRESHNESS_MS);
  const freshComputer = await Computer.findOne({
    organisationId: record.organisationId,
    assignedUserId: record.userId,
    status: { $ne: 'revoked' },
    lastHeartbeatAt: { $gte: fiveMinutesAgo },
  })
    .select('_id')
    .lean();

  if (!freshComputer) {
    stats.skippedStaleHeartbeat += 1;
    return;
  }

  const idleThresholdSeconds = Number(orgSettings.idleThresholdSeconds ?? 180);
  const idleAlertExtraMinutes = Number(orgSettings.idleAlertExtraMinutes ?? 10);
  const alertLimitSeconds = idleThresholdSeconds + idleAlertExtraMinutes * 60;

  let episodeStart = new Date(record.idleEpisodeStartedAt);
  if (orgSettings.lunchEnabled && orgSettings.lunchEnd) {
    const todayIst = getIstDateString(now);
    const lunchEndUtc = new Date(`${todayIst}T${orgSettings.lunchEnd}:00.000+05:30`);
    if (
      !Number.isNaN(lunchEndUtc.getTime()) &&
      now.getTime() >= lunchEndUtc.getTime() &&
      episodeStart.getTime() < lunchEndUtc.getTime()
    ) {
      episodeStart = lunchEndUtc;
    }
  }
  const idleSeconds = Math.max(0, Math.floor((now.getTime() - episodeStart.getTime()) / 1000));

  if (idleSeconds < alertLimitSeconds) {
    stats.skippedNotIdleLongEnough += 1;
    return;
  }

  const orgIdObj = new mongoose.Types.ObjectId(String(record.organisationId));
  const empIdStr = String(record.userId);
  const recipients = await resolveSameOrgRecipients(
    orgIdObj,
    orgSettings.idleAlertRecipientIds || [],
    empIdStr
  );

  if (recipients.length === 0) {
    stats.skippedNoRecipients += 1;
    return;
  }

  const members = await getOrganisationMembers(orgIdObj);
  const empMember = members.find((m) => m.id === empIdStr);
  if (!empMember || !empMember.isActive) {
    stats.skippedClockedOutOrActive += 1;
    return;
  }

  const idleMinutes = Math.max(1, Math.floor(idleSeconds / 60));
  const timeIst = formatIstClock12h(now);
  const message = `${empMember.name} has been idle for ${idleMinutes} minute${idleMinutes === 1 ? '' : 's'} (at ${timeIst}).`;
  const dedupeKey = `${String(orgIdObj)}:${empIdStr}:${episodeStart.toISOString()}`;

  const docs = recipients.map((recipientUserId) => ({
    organisationId: orgIdObj,
    recipientUserId,
    type: 'EXTENDED_IDLE' as const,
    employeeId: new mongoose.Types.ObjectId(empIdStr),
    employeeName: empMember.name,
    idleMinutes,
    message,
    createdAt: now,
    readAt: null,
    dedupeKey,
  }));

  try {
    await Notification.insertMany(docs, { ordered: false });
  } catch (insertErr: any) {
    // Ignore duplicate key errors (E11000) from idempotent dedupeKey
    if (insertErr?.code !== 11000 && !String(insertErr?.message || '').includes('E11000')) {
      throw insertErr;
    }
  }

  await Attendance.updateOne(
    { _id: record._id },
    { $set: { idleEpisodeAlertSent: true } }
  );

  stats.alerted += 1;
}

export async function evaluateExtendedIdleForRecord(record: IAttendance): Promise<void> {
  try {
    const org = await Organisation.findById(record.organisationId).select('settings status').lean();
    if (!org || org.status === 'suspended') return;
    const stats = emptyStats();
    await evaluateAttendanceRecord(record, org, getServerNow(), stats);
  } catch (err) {
    logger.error(`Extended idle sync evaluation failed: ${(err as Error).message}`);
  }
}

export async function runIdleAlertEvaluation(): Promise<EvaluationStats> {
  const stats = emptyStats();
  try {
    const now = getServerNow();
    const todayIst = getIstDateString(now);

    const candidateRecords = await Attendance.find({
      date: todayIst,
      isCurrentlyActive: false,
      idleEpisodeStartedAt: { $ne: null },
    });

    if (candidateRecords.length === 0) {
      logger.info(
        `IdleAlertEvaluator: checked=0 alerted=0 skipped={clockedOutOrActive:0,outsideShift:0,lunchBreak:0,staleHeartbeat:0,notIdleLongEnough:0,alreadyAlerted:0,noRecipients:0} errors=0`
      );
      return stats;
    }

    const orgIds = Array.from(new Set(candidateRecords.map((r) => String(r.organisationId))));
    const orgDocs = await Organisation.find({ _id: { $in: orgIds }, status: { $ne: 'suspended' } })
      .select('settings status')
      .lean();
    const orgMap = new Map(orgDocs.map((o) => [String(o._id), o]));

    for (const record of candidateRecords) {
      try {
        const orgDoc = orgMap.get(String(record.organisationId));
        if (!orgDoc) {
          stats.checked += 1;
          stats.skippedClockedOutOrActive += 1;
          continue;
        }
        await evaluateAttendanceRecord(record, orgDoc, now, stats);
      } catch (recErr) {
        stats.errors += 1;
        logger.error(`IdleAlertEvaluator record error: ${(recErr as Error).message}`);
      }
    }

    logger.info(
      `IdleAlertEvaluator: checked=${stats.checked} alerted=${stats.alerted} skipped={clockedOutOrActive:${stats.skippedClockedOutOrActive},outsideShift:${stats.skippedOutsideShift},lunchBreak:${stats.skippedLunchBreak},staleHeartbeat:${stats.skippedStaleHeartbeat},notIdleLongEnough:${stats.skippedNotIdleLongEnough},alreadyAlerted:${stats.skippedAlreadyAlerted},noRecipients:${stats.skippedNoRecipients}} errors=${stats.errors}`
    );
  } catch (err) {
    stats.errors += 1;
    logger.error(`IdleAlertEvaluator run failed: ${(err as Error).message}`);
  }
  return stats;
}

export function startIdleAlertCron(intervalMs: number = EVALUATOR_INTERVAL_MS): void {
  if (idleAlertTimer) {
    clearInterval(idleAlertTimer);
  }
  logger.info(`Extended Idle Alert evaluator started (Interval: ${Math.round(intervalMs / 1000)}s).`);

  // Initial pass shortly after boot so restarts recover pending idle episodes
  setTimeout(() => {
    runIdleAlertEvaluation().catch((err) => {
      logger.error(`Initial idle alert evaluation failed: ${(err as Error).message}`);
    });
  }, 15000);

  idleAlertTimer = setInterval(() => {
    runIdleAlertEvaluation().catch((err) => {
      logger.error(`Scheduled idle alert evaluation failed: ${(err as Error).message}`);
    });
  }, intervalMs);

  idleAlertTimer.unref?.();
}

export function stopIdleAlertCron(): void {
  if (idleAlertTimer) {
    clearInterval(idleAlertTimer);
    idleAlertTimer = null;
    logger.info('Extended Idle Alert evaluator stopped.');
  }
}
