# System Architecture Overview

## Multi-Organisation Employee Monitoring & Workforce Management Platform

### 1. High-Level Architecture

```text
+-------------------------------------------------------+
|                Admin & Manager Clients                |
|           (React 18 + Vite + Tailwind CSS)            |
+-------------------------------------------------------+
                           |
                           | HTTPS / WSS
                           v
+-------------------------------------------------------+
|             Backend Application API Layer             |
|         (Node.js + Express + TypeScript)              |
|                                                       |
|  - Multi-Tenant Scoping Middleware                    |
|  - JWT Authentication & RBAC Guard                    |
|  - Agent Management & Ingestion Pipelines             |
|  - Storage Engine (Object Storage / Local FS adapter) |
+-------------------------------------------------------+
              |                                 |
              v                                 v
+---------------------------+     +---------------------------+
|    MongoDB Multi-Tenant   |     |    Screenshot Storage     |
|   (Mongoose Collections)  |     |   (S3 / Disk Storage)     |
+---------------------------+     +---------------------------+
              ^
              | HTTPS (Restricted Ingestion Endpoints)
              |
+-------------------------------------------------------+
|            Windows Monitoring Agent (Python)          |
|                                                       |
|  - Windows Service / Background Daemon                |
|  - SQLite Offline Queue & Retry Dispatcher            |
|  - Attendance, Application, Browser, Power Trackers   |
|  - Periodic Screen Capturer (Policy-Driven)           |
+-------------------------------------------------------+
```

### 2. Multi-Tenancy Design
- Every tenant record contains an `organisationId` reference.
- Agent and Web clients authenticate through distinct tokens:
  - Web users receive signed JWT tokens containing `userId`, `organisationId`, and granted `permissions`.
  - Agents receive dedicated device tokens bound strictly to their registered `computerId` and `organisationId`.
- No client query can override tenant boundaries; all controller queries derive tenant constraints from the verified token.

### 3. Isolation Boundaries
- The Windows Agent NEVER communicates directly with MongoDB.
- All uploads and queries transition through verified Express endpoints.
- Binary blobs (screenshots) are stored on file/object storage; MongoDB retains only indexed metadata.
