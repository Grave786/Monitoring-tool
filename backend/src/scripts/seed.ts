import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Organisation } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { Attendance } from '../models/Attendance.js';
import { Computer } from '../models/Computer.js';
import { SystemEvent } from '../models/SystemEvent.js';
import fs from 'fs';
import path from 'path';
import { AppActivity } from '../models/AppActivity.js';
import { BrowserActivity } from '../models/BrowserActivity.js';
import { Screenshot } from '../models/Screenshot.js';
import { AuditLog } from '../models/AuditLog.js';
import { hashPassword } from '../utils/auth.js';
import { logger } from '../utils/logger.js';

async function seed() {
  try {
    await connectDatabase();
    logger.info('Running database seed script...');

    // Check if default organisation exists
    let org = await Organisation.findOne({ slug: 'acme-corp' });
    if (!org) {
      org = await Organisation.create({
        name: 'Acme Corporation',
        slug: 'acme-corp',
        domain: 'acme.com',
        plan: 'enterprise',
        status: 'active',
        settings: {
          defaultMonitoringLevel: 'level_1',
          screenshotIntervalSeconds: 300,
          dataRetentionDays: 90,
          idleThresholdSeconds: 180,
          workHours: {
            startTime: '09:00',
            endTime: '18:00',
            timezone: 'UTC',
          },
        },
      });
      logger.info(`Created default organisation: ${org.name} (${org._id})`);
    } else {
      logger.info(`Default organisation already exists: ${org.name}`);
    }

    // Check if default admin exists
    let admin = await User.findOne({ organisationId: org._id, email: 'admin@acme.com' });
    if (!admin) {
      const passwordHash = await hashPassword('Admin@123456');
      admin = await User.create({
        organisationId: org._id,
        name: 'System Administrator',
        email: 'admin@acme.com',
        passwordHash,
        role: 'admin',
        department: 'Information Technology',
        designation: 'Global Admin',
        status: 'active',
      });
      logger.info(`Created default admin: ${admin.email}`);
    } else {
      logger.info(`Default admin user already exists: ${admin.email}`);
    }

    // Create a demo HR user (Level 1 monitoring)
    let hrUser = await User.findOne({ organisationId: org._id, email: 'hr@acme.com' });
    if (!hrUser) {
      const passwordHash = await hashPassword('Hr@123456');
      hrUser = await User.create({
        organisationId: org._id,
        name: 'Sarah Connor',
        email: 'hr@acme.com',
        passwordHash,
        role: 'hr',
        department: 'Human Resources',
        designation: 'HR Lead',
        status: 'active',
      });
      logger.info(`Created default HR user: ${hrUser.email}`);
    } else {
      logger.info(`Default HR user already exists: ${hrUser.email}`);
    }

    // Create a demo Employee (Level 2 monitoring)
    let empUser = await User.findOne({ organisationId: org._id, email: 'john.doe@acme.com' });
    if (!empUser) {
      const passwordHash = await hashPassword('User@123456');
      empUser = await User.create({
        organisationId: org._id,
        name: 'John Doe',
        email: 'john.doe@acme.com',
        passwordHash,
        role: 'employee',
        department: 'Engineering',
        designation: 'Software Engineer',
        status: 'active',
      });
      logger.info(`Created default employee user: ${empUser.email}`);
    } else {
      logger.info(`Default employee user already exists: ${empUser.email}`);
    }

    // Seed Today's Attendance Records
    const today = new Date().toISOString().split('T')[0];

    // Attendance for John Doe
    let johnAttendance = await Attendance.findOne({ organisationId: org._id, userId: empUser!._id, date: today });
    if (!johnAttendance) {
      const clockIn = new Date();
      clockIn.setHours(9, 15, 0, 0);
      const clockOut = new Date();
      johnAttendance = await Attendance.create({
        organisationId: org._id,
        userId: empUser!._id,
        date: today,
        clockIn,
        clockOut,
        totalActiveSeconds: 5 * 3600 + 45 * 60, // 5h 45m
        totalIdleSeconds: 42 * 60,              // 42m
        totalWorkSeconds: 6 * 3600 + 27 * 60,
        productivityScore: 89,
        isCurrentlyActive: true,
        status: 'present',
        lastSyncAt: new Date(),
      });
      logger.info('Seeded attendance record for John Doe');
    }

    // Attendance for Sarah Connor
    let sarahAttendance = await Attendance.findOne({ organisationId: org._id, userId: hrUser!._id, date: today });
    if (!sarahAttendance) {
      const clockIn = new Date();
      clockIn.setHours(9, 0, 0, 0);
      const clockOut = new Date();
      sarahAttendance = await Attendance.create({
        organisationId: org._id,
        userId: hrUser!._id,
        date: today,
        clockIn,
        clockOut,
        totalActiveSeconds: 6 * 3600 + 10 * 60, // 6h 10m
        totalIdleSeconds: 35 * 60,              // 35m
        totalWorkSeconds: 6 * 3600 + 45 * 60,
        productivityScore: 91,
        isCurrentlyActive: false,
        status: 'present',
        lastSyncAt: new Date(Date.now() - 15 * 60 * 1000), // on break 15m ago
      });
      logger.info('Seeded attendance record for Sarah Connor');
    }

    // Seed System & Power Events for Workstations
    const computer = await Computer.findOne({ organisationId: org._id });
    if (computer) {
      const existingEventsCount = await SystemEvent.countDocuments({ computerId: computer._id });
      if (existingEventsCount === 0) {
        const baseTime = new Date();
        baseTime.setHours(9, 0, 0, 0);

        await SystemEvent.create([
          {
            organisationId: org._id,
            computerId: computer._id,
            userId: empUser!._id,
            eventType: 'startup',
            eventTimestamp: new Date(baseTime.getTime() - 15 * 60 * 1000), // 8:45 AM
            details: {
              batteryPercent: 100,
              isPlugged: true,
              powerSource: 'AC',
              uptimeSeconds: 0,
              notes: 'Clean OS system startup',
            },
          },
          {
            organisationId: org._id,
            computerId: computer._id,
            userId: empUser!._id,
            eventType: 'unlock',
            eventTimestamp: baseTime, // 9:00 AM
            details: {
              batteryPercent: 99,
              isPlugged: true,
              powerSource: 'AC',
              notes: 'Windows user session unlocked',
            },
          },
          {
            organisationId: org._id,
            computerId: computer._id,
            userId: empUser!._id,
            eventType: 'lock',
            eventTimestamp: new Date(baseTime.getTime() + 3 * 3600 * 1000), // 12:00 PM
            details: {
              batteryPercent: 95,
              isPlugged: true,
              powerSource: 'AC',
              notes: 'User locked workstation for lunch break',
            },
          },
          {
            organisationId: org._id,
            computerId: computer._id,
            userId: empUser!._id,
            eventType: 'unlock',
            eventTimestamp: new Date(baseTime.getTime() + 3.75 * 3600 * 1000), // 12:45 PM
            details: {
              batteryPercent: 94,
              isPlugged: true,
              powerSource: 'AC',
              notes: 'Workstation resumed from break',
            },
          },
        ]);
        logger.info('Seeded system & power monitoring events');
      }
    }

    // Seed Application Activity Records for Today
    const existingAppActivities = await AppActivity.countDocuments({ organisationId: org._id, date: today });
    if (existingAppActivities === 0 && computer) {
      await AppActivity.create([
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          appName: 'Visual Studio Code',
          processName: 'Code.exe',
          windowTitle: 'Monitoring Tool - AttendancePage.tsx',
          activeDurationSeconds: 3 * 3600 + 25 * 60, // 3h 25m
          category: 'development',
          isProductive: true,
          lastActiveAt: new Date(),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          appName: 'Google Chrome',
          processName: 'chrome.exe',
          windowTitle: 'GitHub - Pull Request #42: Multi-Tenancy Architecture',
          activeDurationSeconds: 1 * 3600 + 45 * 60, // 1h 45m
          category: 'browsing',
          isProductive: true,
          lastActiveAt: new Date(Date.now() - 30 * 60 * 1000),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          appName: 'Slack',
          processName: 'slack.exe',
          windowTitle: '#engineering-standup | Acme Team',
          activeDurationSeconds: 45 * 60, // 45m
          category: 'communication',
          isProductive: true,
          lastActiveAt: new Date(Date.now() - 45 * 60 * 1000),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          appName: 'Microsoft Excel',
          processName: 'excel.exe',
          windowTitle: 'Q4_Engineering_Capacity_Model.xlsx',
          activeDurationSeconds: 30 * 60, // 30m
          category: 'productivity',
          isProductive: true,
          lastActiveAt: new Date(Date.now() - 60 * 60 * 1000),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          appName: 'Spotify',
          processName: 'spotify.exe',
          windowTitle: 'Spotify Free - Deep Focus Ambient',
          activeDurationSeconds: 20 * 60, // 20m
          category: 'entertainment',
          isProductive: false,
          lastActiveAt: new Date(Date.now() - 90 * 60 * 1000),
        },
      ]);
      logger.info('Seeded application activity records');
    }

    // Seed Browser Activity Records for Today
    const existingBrowserActivities = await BrowserActivity.countDocuments({ organisationId: org._id, date: today });
    if (existingBrowserActivities === 0 && computer) {
      await BrowserActivity.create([
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          browserName: 'Google Chrome',
          domain: 'github.com',
          pageTitle: 'Pull Requests · acme-corp/workforce-monitor',
          category: 'productivity',
          isProductive: true,
          activeDurationSeconds: 45 * 60, // 45m
          visitCount: 12,
          lastActiveAt: new Date(Date.now() - 15 * 60 * 1000),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          browserName: 'Google Chrome',
          domain: 'stackoverflow.com',
          pageTitle: 'TypeScript Mongoose Compound Indexes & Upsert Patterns - Stack Overflow',
          category: 'productivity',
          isProductive: true,
          activeDurationSeconds: 25 * 60, // 25m
          visitCount: 7,
          lastActiveAt: new Date(Date.now() - 35 * 60 * 1000),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          browserName: 'Microsoft Edge',
          domain: 'jira.atlassian.net',
          pageTitle: 'ACM-104: Windows Agent Telemetry Sync & Win32 APIs - Jira',
          category: 'productivity',
          isProductive: true,
          activeDurationSeconds: 30 * 60, // 30m
          visitCount: 5,
          lastActiveAt: new Date(Date.now() - 50 * 60 * 1000),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          browserName: 'Google Chrome',
          domain: 'docs.google.com',
          pageTitle: 'Q4 Architecture Specification & Privacy Notice - Google Docs',
          category: 'productivity',
          isProductive: true,
          activeDurationSeconds: 20 * 60, // 20m
          visitCount: 4,
          lastActiveAt: new Date(Date.now() - 70 * 60 * 1000),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          browserName: 'Google Chrome',
          domain: 'youtube.com',
          pageTitle: 'Lo-Fi Chill Beats to Focus & Code to - YouTube',
          category: 'entertainment',
          isProductive: false,
          activeDurationSeconds: 15 * 60, // 15m
          visitCount: 2,
          lastActiveAt: new Date(Date.now() - 110 * 60 * 1000),
        },
        {
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          browserName: 'Microsoft Edge',
          domain: 'reddit.com',
          pageTitle: 'r/webdev - Best practices for privacy-preserving employee monitoring in 2026',
          category: 'entertainment',
          isProductive: false,
          activeDurationSeconds: 10 * 60, // 10m
          visitCount: 3,
          lastActiveAt: new Date(Date.now() - 125 * 60 * 1000),
        },
      ]);
      logger.info('Seeded browser activity records for Google Chrome & Microsoft Edge');
    }

    // Seed Isolated Screenshots (Phase 10: REQ-009, REQ-010, REQ-034)
    const existingScreenshots = await Screenshot.countDocuments({ organisationId: org._id, date: today });
    if (existingScreenshots === 0 && computer) {
      const storageDir = path.join(process.cwd(), 'storage', 'screenshots', org._id.toString(), empUser!._id.toString());
      if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
      }

      // Minimal valid WebP image buffer
      const dummyWebP = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACyAgCdASoCAAIALmk0mk0iIiIiIgBoSygABc6WWgAA/veff/0PP8bA//LwYAAA', 'base64');

      const mockCaptures = [
        {
          title: 'Monitoring Tool - ScreenshotCapturer.py - Visual Studio Code',
          proc: 'Code.exe',
          timeOffset: 10 * 60 * 1000,
        },
        {
          title: 'GitHub - Pull Request #42: Phase 10 Screenshot Engine - Google Chrome',
          proc: 'chrome.exe',
          timeOffset: 25 * 60 * 1000,
        },
        {
          title: 'Jira - ACM-105: Screenshot Compression & Storage Isolation - Microsoft Edge',
          proc: 'msedge.exe',
          timeOffset: 45 * 60 * 1000,
        },
        {
          title: '#engineering-general | Acme Corp Internal Communications - Slack',
          proc: 'slack.exe',
          timeOffset: 65 * 60 * 1000,
        },
        {
          title: 'Administrator: Windows PowerShell - npm run build (vite v6.4.4)',
          proc: 'powershell.exe',
          timeOffset: 90 * 60 * 1000,
        },
        {
          title: 'Q4 Product Architecture & Monitoring Policy RFC - Google Docs - Google Chrome',
          proc: 'chrome.exe',
          timeOffset: 120 * 60 * 1000,
        },
      ];

      for (const cap of mockCaptures) {
        const fileId = new mongoose.Types.ObjectId();
        const filename = `${Date.now() - cap.timeOffset}_${fileId}.webp`;
        const absPath = path.join(storageDir, filename);
        const relPath = path.join('storage', 'screenshots', org._id.toString(), empUser!._id.toString(), filename);

        await fs.promises.writeFile(absPath, dummyWebP);

        await Screenshot.create({
          _id: fileId,
          organisationId: org._id,
          userId: empUser!._id,
          computerId: computer._id,
          date: today,
          timestamp: new Date(Date.now() - cap.timeOffset),
          filePath: relPath,
          mimeType: 'image/webp',
          fileSizeBytes: dummyWebP.length,
          width: 1920,
          height: 1080,
          activeWindow: cap.title,
          activeProcess: cap.proc,
          monitoringLevel: 'level_2',
        });
      }
      logger.info('Seeded Level 2 compressed screenshot captures in isolated storage');
    }

    // Seed realistic compliance Audit Logs (Phase 12)
    const existingAuditCount = await AuditLog.countDocuments({ organisationId: org._id });
    if (existingAuditCount === 0) {
      await AuditLog.insertMany([
        {
          organisationId: org._id,
          userId: admin?._id,
          actorName: admin?.name || 'Administrator',
          actorEmail: admin?.email || 'admin@acme.com',
          action: 'AUTH_LOGIN_SUCCESS',
          category: 'authentication',
          severity: 'info',
          resourceType: 'User',
          resourceId: admin?._id.toString(),
          description: 'Administrator authenticated into tenant console via web dashboard',
          details: { ip: '192.168.1.105', method: 'password', mfaVerified: true },
          ipAddress: '192.168.1.105',
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          createdAt: new Date(Date.now() - 3600 * 1000 * 4),
        },
        {
          organisationId: org._id,
          userId: admin?._id,
          actorName: admin?.name || 'Administrator',
          actorEmail: admin?.email || 'admin@acme.com',
          action: 'MONITORING_POLICY_CHANGED',
          category: 'policy',
          severity: 'warning',
          resourceType: 'Organisation',
          resourceId: org._id.toString(),
          description: 'Updated organisation-wide privacy monitoring policies (Level 1 enforced for HR & Managers)',
          details: { previousLevel: 'level_2', newLevel: 'level_1', screenshotInterval: 300 },
          ipAddress: '192.168.1.105',
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          createdAt: new Date(Date.now() - 3600 * 1000 * 3),
        },
        {
          organisationId: org._id,
          userId: admin?._id,
          actorName: admin?.name || 'Administrator',
          actorEmail: admin?.email || 'admin@acme.com',
          action: 'DEVICE_PAIRED',
          category: 'device',
          severity: 'info',
          resourceType: 'Computer',
          resourceId: computer?._id?.toString() || 'dev-comp-1',
          description: `Workstation '${computer?.computerName || 'DEV-WORKSTATION'}' paired with tenant using hardware GUID token`,
          details: { computerName: computer?.computerName || 'DEV-WORKSTATION', os: computer?.osPlatform || 'Windows', agentVersion: '1.0.0' },
          ipAddress: '192.168.1.42',
          userAgent: 'WorkforceIQ-Agent/1.0.0 (Windows)',
          createdAt: new Date(Date.now() - 3600 * 1000 * 2),
        },
        {
          organisationId: org._id,
          userId: admin?._id,
          actorName: admin?.name || 'Administrator',
          actorEmail: admin?.email || 'admin@acme.com',
          action: 'REPORT_EXPORTED',
          category: 'monitoring',
          severity: 'info',
          resourceType: 'Report',
          description: 'Exported employee timesheet summary report (RFC-4180 CSV format)',
          details: { reportType: 'timesheets', format: 'csv', recordCount: 14 },
          ipAddress: '192.168.1.105',
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          createdAt: new Date(Date.now() - 3600 * 1000 * 1),
        },
        {
          organisationId: org._id,
          actorName: 'Security Sentinel',
          action: 'SECURITY_RATE_LIMIT_EXCEEDED',
          category: 'security',
          severity: 'critical',
          resourceType: 'API_GATEWAY',
          resourceId: '/api/v1/auth/login',
          description: 'Throttled excessive authentication requests exceeding 10 req/min threshold',
          details: { ip: '203.0.113.195', endpoint: '/api/v1/auth/login', blockedAttempts: 12 },
          ipAddress: '203.0.113.195',
          userAgent: 'Python-urllib/3.10',
          createdAt: new Date(Date.now() - 1800 * 1000),
        },
      ]);
      logger.info('Seeded compliant Phase 12 audit log records with info, warning, and critical events');
    }

    logger.info('Database seeding completed successfully!');
    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    logger.error(`Seed failed: ${(error as Error).message}`);
    process.exit(1);
  }
}

seed();
