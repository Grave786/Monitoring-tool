# System Requirements & Traceability Matrix

## Project: Multi-Organisation Employee Monitoring & Workforce Management Platform
**Status**: In Progress  
**Current Phase**: Phase 14 — Configurable Data Retention & Automated Purge Engine (Completed)  
**Next Phase**: Phase 15 & 16 — Agent Offline SQLite Resiliency & PyInstaller Distribution (REQ-026 & REQ-035)  
**Last Updated**: 2026-10-19

---

## 1. Requirement Traceability Matrix

| Req ID | Requirement Description | Target Phase | Status | Notes / Verification |
|---|---|---|---|---|
| **REQ-001** | Multi-organisation architecture | Phase 1 & 2 | Completed | Multi-tenant schema isolation, organisation registration, and tenant scoping |
| **REQ-002** | Strict organisation data isolation | Phase 2 | Completed | tenantGuard middleware enforces organisationId constraints on all operations |
| **REQ-003** | Employee CRUD & lifecycle | Phase 2 & 4 | Completed | Full member directory, role assignment, and employee provisioning API & UI |
| **REQ-004** | Windows Agent executable & service | Phase 1, 5, 16 | In Progress | Agent foundation established, hardware GUID provisioning & telemetry loop active |
| **REQ-005** | Attendance tracking engine | Phase 6 | Completed | Session-based clock-in/out and timesheet persistence |
| **REQ-006** | Windows login tracking | Phase 6 | Completed | Session start detection and automated initial clock-in |
| **REQ-007** | Windows logout tracking | Phase 6 | Completed | Session end timestamping and last activity sync |
| **REQ-008** | Active time vs Inactive time | Phase 6 | Completed | Win32 GetLastInputInfo input idle timer integration and active/idle split |
| **REQ-009** | Screenshots capture & compression | Phase 10 | Completed | Pillow/PIL screen capture with local WebP/JPEG 75Q compression before upload |
| **REQ-010** | Configurable screenshot interval | Phase 3 & 10 | Completed | Dynamic monitoring policy (Level 1 disabled, Level 2 enabled with configurable interval) |
| **REQ-011** | Lock / Unlock event monitoring | Phase 7 | Completed | Win32 OpenInputDesktop lock detection & session state tracking |
| **REQ-012** | Sleep / Wake power monitoring | Phase 7 | Completed | System sleep/wake lifecycle ingestion & status reflection |
| **REQ-013** | Battery & charging status | Phase 7 | Completed | psutil.sensors_battery power source & battery level telemetry |
| **REQ-014** | System startup & shutdown | Phase 7 | Completed | Startup/shutdown event dispatcher and audit timeline |
| **REQ-015** | Application activity (window title/time) | Phase 8 | Completed | Win32 GetForegroundWindow + psutil process metadata, automatic category classification, and timeline logs |
| **REQ-016** | Browser activity tracking | Phase 9 | Completed | Privacy-preserving root domain extraction, tab title sanitization, visit counts, and category classification |
| **REQ-017** | Google Chrome support | Phase 9 | Completed | Chrome process inspection, title brand suffix strip, active tab & domain resolution |
| **REQ-018** | Microsoft Edge support | Phase 9 | Completed | Edge process inspection, multi-page title strip, profile & workspace isolation |
| **REQ-019** | Monitoring Level 1 (No screenshots) | Phase 2 & 3 | Completed | Level 1 privacy policy enforced across backend, agent, and UI |
| **REQ-020** | Monitoring Level 2 (Full monitoring) | Phase 2 & 3 | Completed | Level 2 full monitoring policy mapping & telemetry dispatch |
| **REQ-021** | HR Role mapped to Level 1 | Phase 2 & 3 | Completed | Default role policy mapping verified in seed and pairing |
| **REQ-022** | Manager Role mapped to Level 1 | Phase 2 & 3 | Completed | Default role policy mapping verified in seed and pairing |
| **REQ-023** | BDA Role mapped to Level 1 | Phase 2 & 3 | Completed | Default role policy mapping verified in seed and pairing |
| **REQ-024** | Configured roles mapped to Level 2 | Phase 2 & 3 | Completed | Fallback / default Level 2 for technical and employee roles |
| **REQ-025** | Role-Based Access Control (RBAC) | Phase 2 & 3 | Completed | requireRoles middleware guard and frontend UI permission controls |
| **REQ-026** | Offline agent with SQLite queue | Phase 5 | In Progress | SQLite metadata and event queue schema operational |
| **REQ-027** | Agent heartbeat mechanism | Phase 2 & 5 | Completed | Live telemetry heartbeat ingestion and agent status tracking |
| **REQ-028** | Device registration & pairing token | Phase 2, 4 & 5 | Completed | Automated machine GUID pairing, device tokens, and cached SQLite credentials |
| **REQ-029** | Enterprise Admin Web Dashboard | Phase 1 & onwards | In Progress | Multi-tenant auth, user directory, device monitor, and settings views active |
| **REQ-030** | Workforce analytics & reporting | Phase 11 | Completed | Multi-dimensional aggregated summaries, daily velocity charts, department filters, and RFC-4180 CSV exports |
| **REQ-031** | Comprehensive Audit Logging | Phase 12 | Completed | Tamper-evident admin action ledger, security event alerts, CSV compliance export, and payload inspector |
| **REQ-032** | Security hardening & JWT auth | Phase 2 & 13 | Completed | Sliding-window IP rate limiters on auth & API gateways, cross-tenant anti-tampering guards, and Helmet security headers |
| **REQ-033** | Configurable data retention policies | Phase 14 | Completed | Automated 24h background cron daemon, physical disk screenshot unlinking, telemetry cleanup, and audit logging |
| **REQ-034** | Isolated screenshot storage | Phase 10 | Completed | Multi-tenant filesystem hierarchy (storage/screenshots/:orgId/:userId), token-guarded delivery |
| **REQ-035** | PyInstaller Windows EXE installer | Phase 16 | Planned | Standalone single-file/installer packaging |

---

## 2. Compliance and Anti-Surveillance Controls
- No keylogging (REQ-SEC-01)
- No password or credential harvesting (REQ-SEC-02)
- No private communication body interception (REQ-SEC-03)
- Explicit monitoring notice and policy alignment (REQ-SEC-04)
