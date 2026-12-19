export interface HealthResponse {
  success: boolean;
  message: string;
  data: {
    status: 'healthy' | 'degraded';
    timestamp: string;
    uptimeSeconds: number;
    environment: string;
    version: string;
    database: {
      state: string;
      connected: boolean;
      host: string;
      databaseName: string;
    };
    system: {
      nodeVersion: string;
      memoryUsageMb: {
        rss: number;
        heapTotal: number;
        heapUsed: number;
      };
    };
  };
  meta: {
    serverTime: number;
  };
}

export interface User {
  id?: string;
  _id?: string;
  emp_id?: string;
  name: string;
  email: string;
  role: 'super_admin' | 'admin' | 'manager' | 'hr' | 'bda' | 'employee' | (string & {});
  department?: string;
  designation?: string;
  status: 'active' | 'inactive' | 'suspended' | 'pending' | 'approved' | string;
  isActive?: boolean;
  source?: 'modern' | 'legacy';
  authSource?: 'local' | 'hrms';
  mustChangePassword?: boolean;
  permissions?: string[];
  createdAt?: string;
  lastLoginAt?: string;
}

export interface CustomRole {
  _id: string;
  organisationId: string;
  name: string;
  role_name?: string;
  normalizedName: string;
  monitoringLevel: 'level_1' | 'level_2';
  permissions?: string[];
  createdAt?: string;
  created_at?: string;
}

export interface OrganisationSettings {
  defaultMonitoringLevel: 'level_1' | 'level_2';
  screenshotIntervalSeconds: number;
  dataRetentionDays: number;
  idleThresholdSeconds: number;
  shiftStart?: string;
  shiftEnd?: string;
  lateAfter?: string;
  earlyBefore?: string;
  lunchEnabled?: boolean;
  lunchStart?: string;
  lunchEnd?: string;
  workHours?: {
    startTime: string;
    endTime: string;
    timezone: string;
  };
}

export interface Organisation {
  id: string;
  org_id?: string;
  org_name?: string;
  location?: string;
  org_type?: string;
  admin_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  name: string;
  slug: string;
  domain?: string;
  plan: 'starter' | 'business' | 'enterprise';
  status: 'active' | 'suspended' | 'trial';
  limits?: {
    maxUsers: number;
    maxDevices: number;
  };
  settings: OrganisationSettings;
}

export async function fetchAuthConfig(): Promise<{ registrationOpen: boolean }> {
  try {
    const response = await fetch(apiUrl('/api/v1/auth/config'));
    const data = await response.json();
    if (response.ok && data?.success) {
      return { registrationOpen: Boolean(data.data?.registrationOpen) };
    }
  } catch {
    // Default to closed if unreachable
  }
  return { registrationOpen: false };
}

export interface ComputerDevice {
  id: string;
  computerName: string;
  machineGuid: string;
  osPlatform: string;
  osVersion: string;
  agentVersion: string;
  status: 'online' | 'offline';
  sessionState?: 'unlocked' | 'locked' | 'sleeping' | 'shutdown';
  powerStatus?: {
    batteryPercent?: number;
    isPlugged?: boolean;
    powerSource?: 'AC' | 'Battery';
  };
  monitoringLevel: 'level_1' | 'level_2';
  assignedUser?: {
    _id: string;
    name: string;
    email: string;
    role: string;
    department?: string;
  };
  lastHeartbeatAt?: string;
  telemetry?: {
    cpuPercent?: number;
    memoryPercent?: number;
    diskPercent?: number;
    activeWindow?: string;
    activeProcess?: string;
    uptimeSeconds?: number;
  };
  createdAt: string;
}

const rawApiUrl = (import.meta.env.VITE_API_URL || '').trim();
const API_ORIGIN = rawApiUrl
  .replace(/\/+$/, '')
  .replace(/\/api\/v1$/i, '')
  .replace(/\/+$/, '');

export const apiUrl = (path: string): string => `${API_ORIGIN}${path}`;

const getAuthHeaders = (): HeadersInit => {
  const token = localStorage.getItem('workforce_access_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export interface DashboardSummaryResponse {
  range: { from: string; to: string; todayIst: string };
  scope: 'organisation' | 'self';
  permissions: { canViewScreenshots: boolean; isOrgWide: boolean };
  kpis: {
    presentCount: number;
    totalEmployees: number;
    onlineDevicesCount: number;
    lateOrHalfDayCount: number;
    totalActiveSeconds: number;
    averageProductivity: number;
    idleShare: number;
  };
  attendanceChart: {
    date: string;
    present: number;
    halfDay: number;
    absent: number;
  }[];
  todayAttendance: {
    id: string;
    userName: string;
    userEmail: string;
    department: string;
    clockIn: string;
    status: 'present' | 'half_day' | 'absent';
  }[];
  topApplications: {
    processName: string;
    appName: string;
    category: string;
    isProductive: boolean;
    totalSeconds: number;
  }[];
  categoryBreakdown: {
    category: string;
    isProductive: boolean;
    totalSeconds: number;
  }[];
  topDomains: {
    domain: string;
    browserName: string;
    category: string;
    isProductive: boolean;
    totalSeconds: number;
  }[];
  liveStatus: {
    id: string;
    userName: string;
    userEmail: string;
    computerName: string;
    isCurrentlyActive: boolean;
    activeWindow: string;
    lastSeenAt: string;
  }[];
  recentEvents: SystemEventItem[];
  recentScreenshots: ScreenshotItem[];
}

export interface IdleNowEmployee {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  computerName: string;
  idleSince: string;
  idleMinutes: number;
  isExtended: boolean;
}

export interface IdleNowResponse {
  idleThresholdSeconds: number;
  extendedLimitSeconds: number;
  lunchBreakActive?: boolean;
  lunchBreak?: {
    enabled: boolean;
    start: string;
    end: string;
  };
  employees: IdleNowEmployee[];
}

export async function fetchDashboardIdleNow(): Promise<IdleNowResponse> {
  const response = await fetch(apiUrl('/api/v1/dashboard/idle-now'), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch currently idle employees');
  }
  return data.data;
}

export async function fetchDashboardSummary(filters?: {
  from?: string;
  to?: string;
}): Promise<DashboardSummaryResponse> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  const qs = params.toString();
  const response = await fetch(
    apiUrl(qs ? `/api/v1/dashboard/summary?${qs}` : '/api/v1/dashboard/summary'),
    { headers: getAuthHeaders() }
  );
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch dashboard summary');
  }
  return data.data;
}


export async function fetchSystemHealth(): Promise<HealthResponse> {
  const response = await fetch(apiUrl('/api/v1/health'));
  if (!response.ok) {
    throw new Error(`Health check failed with status: ${response.status}`);
  }
  return response.json();
}

export async function loginUser(payload: { email: string; password: string; organisationSlug?: string }) {
  const response = await fetch(apiUrl('/api/v1/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Login failed');
  }
  return data.data;
}


export async function registerOrganisation(payload: {
  organisationName: string;
  organisationSlug: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  plan?: string;
}) {
  const response = await fetch(apiUrl('/api/v1/auth/register-org'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Registration failed');
  }
  return data.data;
}


export async function fetchCurrentUser() {
  const response = await fetch(apiUrl('/api/v1/auth/me'), {
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    throw new Error('Failed to retrieve current user session');
  }
  const data = await response.json();
  return data.data;
}


export async function updateMyProfile(payload: {
  name?: string;
  department?: string;
  designation?: string;
}): Promise<{ user: User }> {
  const response = await fetch(apiUrl('/api/v1/auth/me'), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update profile');
  }
  return data.data;
}


export async function changeMyPassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ tokens?: { accessToken: string; refreshToken: string; expiresInSeconds?: number } }> {
  const response = await fetch(apiUrl('/api/v1/auth/change-password'), {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to change password');
  }
  return data.data || {};
}

export async function fetchOrganisation() {
  const response = await fetch(apiUrl('/api/v1/organisations/current'), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch organisation');
  }
  return data.data;
}


export async function updateOrganisationSettings(settings: Partial<OrganisationSettings>, name?: string) {
  const response = await fetch(apiUrl('/api/v1/organisations/current'), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify({ settings, name }),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update settings');
  }
  return data.data;
}

export async function updateOrganisationDetails(payload: {
  name?: string;
  domain?: string;
}) {
  const response = await fetch(apiUrl('/api/v1/organisations/current'), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update organisation settings');
  }
  return data.data;
}

export async function updateMonitoringPolicies(settings: Partial<OrganisationSettings>) {
  const response = await fetch(apiUrl('/api/v1/organisations/current'), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify({ settings }),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update monitoring policies');
  }
  return data.data;
}


export async function fetchTenantStats() {
  const response = await fetch(apiUrl('/api/v1/organisations/stats'), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch tenant stats');
  }
  return data.data;
}


export interface UsersDirectoryMeta {
  count: number;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore?: boolean;
}

export async function fetchUsersDirectory(filters?: {
  role?: string;
  department?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: User[]; meta: UsersDirectoryMeta }> {
  const params = new URLSearchParams();
  if (filters?.role) params.set('role', filters.role);
  if (filters?.department) params.set('department', filters.department);
  if (filters?.status) params.set('status', filters.status);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.page !== undefined) params.set('page', String(filters.page));
  if (filters?.limit !== undefined) params.set('limit', String(filters.limit));

  const response = await fetch(apiUrl(`/api/v1/users?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch users');
  }
  return {
    items: data.data || [],
    meta: data.meta || {
      count: (data.data || []).length,
      total: (data.data || []).length,
      page: filters?.page || 1,
      limit: filters?.limit || 20,
      totalPages: 1,
    },
  };
}

export async function fetchUsersList(filters?: {
  role?: string;
  department?: string;
  status?: string;
  search?: string;
}) {
  const { items } = await fetchUsersDirectory(filters);
  return items;
}


export async function createTenantUser(payload: {
  name: string;
  email: string;
  password?: string;
  role: string;
  department?: string;
  designation?: string;
  mustChangePassword?: boolean;
}) {
  const response = await fetch(apiUrl('/api/v1/users'), {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to create user');
  }
  return data.data;
}


export async function updateTenantUser(
  userId: string,
  payload: {
    name?: string;
    role?: string;
    department?: string;
    designation?: string;
    status?: 'active' | 'inactive' | 'suspended';
    password?: string;
  }
) {
  const response = await fetch(apiUrl(`/api/v1/users/${userId}`), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update user');
  }
  return data.data;
}


export async function resetTenantUserPassword(
  userId: string,
  temporaryPassword?: string
): Promise<{ userId: string; temporaryPassword: string; mustChangePassword: boolean }> {
  const response = await fetch(apiUrl(`/api/v1/users/${userId}/reset-password`), {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(temporaryPassword ? { temporaryPassword } : {}),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to reset user password');
  }
  return data.data;
}


export async function fetchRoles(): Promise<CustomRole[]> {
  const response = await fetch(apiUrl('/api/v1/roles'), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch roles');
  }
  return data.data;
}


export async function fetchRolesDirectory(filters?: {
  search?: string;
  monitoringLevel?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: CustomRole[]; meta: UsersDirectoryMeta }> {
  const params = new URLSearchParams();
  if (filters?.search) params.set('search', filters.search);
  if (filters?.monitoringLevel) params.set('monitoringLevel', filters.monitoringLevel);
  params.set('page', String(filters?.page || 1));
  params.set('limit', String(filters?.limit || 10));

  const response = await fetch(apiUrl(`/api/v1/roles?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch roles');
  }
  return {
    items: data.data || [],
    meta: data.pagination || data.meta || {
      count: (data.data || []).length,
      total: (data.data || []).length,
      page: filters?.page || 1,
      limit: filters?.limit || 10,
      totalPages: 1,
      hasMore: false,
    },
  };
}


export async function createCustomRole(payload: {
  name: string;
  monitoringLevel: 'level_1' | 'level_2';
  permissions?: string[];
}): Promise<CustomRole> {
  const response = await fetch(apiUrl('/api/v1/roles'), {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to create role');
  }
  return data.data;
}


export async function updateCustomRole(
  roleId: string,
  payload: {
    name?: string;
    monitoringLevel?: 'level_1' | 'level_2';
    permissions?: string[];
  }
): Promise<CustomRole> {
  const response = await fetch(apiUrl(`/api/v1/roles/${roleId}`), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update role');
  }
  return data.data;
}


export async function deleteCustomRole(roleId: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/v1/roles/${roleId}`), {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to delete role');
  }
}


export async function fetchRegisteredDevices(): Promise<ComputerDevice[]> {
  const response = await fetch(apiUrl('/api/v1/agents/devices'), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch devices');
  }
  return data.data;
}


export async function updateDevicePolicy(deviceId: string, payload: { monitoringLevel?: string; assignedUserId?: string }) {
  const response = await fetch(apiUrl(`/api/v1/agents/devices/${deviceId}/policy`), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update device policy');
  }
  return data.data;
}


export interface AttendanceAttendee {
  id: string;
  user?: {
    _id: string;
    name: string;
    email: string;
    role: string;
    department?: string;
    designation?: string;
  };
  computer?: {
    _id: string;
    computerName: string;
    osPlatform: string;
    monitoringLevel: string;
  };
  date: string;
  clockIn: string;
  clockOut: string;
  totalActiveSeconds: number;
  totalIdleSeconds: number;
  totalWorkSeconds: number;
  productivityScore: number;
  isOnline: boolean;
  isCurrentlyActive: boolean;
  status: string;
  lastSyncAt: string;
}

export interface AttendanceTodayResponse {
  date: string;
  summary: {
    totalPresent: number;
    currentlyActive: number;
    currentlyIdle: number;
    averageProductivity: number;
  };
  attendees: AttendanceAttendee[];
  pagination?: UsersDirectoryMeta;
}

export async function fetchTodayAttendance(filters?: {
  from?: string;
  to?: string;
  userId?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<AttendanceTodayResponse> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.status) params.set('status', filters.status);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.page !== undefined) params.set('page', String(filters.page));
  if (filters?.limit !== undefined) params.set('limit', String(filters.limit));

  const qs = params.toString();
  const response = await fetch(apiUrl(qs ? `/api/v1/attendance/today?${qs}` : '/api/v1/attendance/today'), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch attendance summary');
  }
  return data.data;
}


export interface MonthlyAttendanceSummaryRow {
  userId: string;
  name: string;
  email: string;
  role: string;
  workingDaysInMonth: number;
  daysPresent: number;
  halfDays: number;
  absentDays: number;
  lateCount: number;
  earlyLogoutCount: number;
  firstLoginDate: string;
  firstLoginTime: string;
  lastLogoutDate: string;
  lastLogoutTime: string;
  missingLogoutDays: number;
  nextDayLogoutDays: number;
  totalWorkSeconds: number;
  totalWorkFormatted: string;
  totalWorkHours: number;
  totalActiveSeconds: number;
  totalActiveFormatted: string;
  totalActiveHours: number;
  totalIdleSeconds: number;
  totalIdleFormatted: string;
  totalIdleHours: number;
  avgDailyActiveSeconds: number;
  avgDailyActiveFormatted: string;
  idlePercentage: number;
  averageProductivity: number;
  averageClockInIst: string;
  averageClockOutIst: string;
}

export interface MonthlyAttendanceDailyRow {
  date: string;
  dateFormatted: string;
  dayName: string;
  userId: string;
  employeeName: string;
  employeeEmail: string;
  status: 'Present' | 'Half Day' | 'Absent' | 'Week Off';
  loginDate: string;
  loginTime: string;
  loginTimeDisplay: string;
  logoutDate: string;
  logoutTime: string;
  logoutTimeDisplay: string;
  logoutStatus: 'Logged out' | 'Not recorded' | 'Still active' | 'Next day' | '';
  firstLoginTime?: string;
  lastLogoutTime?: string;
  sessionCount?: number;
  appLogoutStatus?: string;
  clockInIst: string;
  clockOutIst: string;
  sessionDuration: number;
  sessionDurationFormatted: string;
  totalDurationSeconds: number;
  totalDurationFormatted: string;
  totalDurationHours: number;
  activeSeconds: number;
  activeFormatted: string;
  activeHours: number;
  idleSeconds: number;
  idleFormatted: string;
  idleHours: number;
  idlePercentage: number;
  productivityScore: number;
  isLate: boolean;
  isEarlyLogout: boolean;
  earlyOutFormatted?: string;
  totalDurationHHMM?: string;
  idleHHMM?: string;
}

export interface MonthlyAttendanceLoginRow {
  employeeName: string;
  employeeEmail: string;
  event: string;
  eventDate: string;
  eventTime: string;
  timeIst: string;
  source: string;
  ipAddress: string;
}

export interface MonthlyAttendanceSessionRow {
  userId: string;
  employee: string;
  email: string;
  source: 'agent' | 'web';
  startDate: string;
  startTime: string;
  startType: 'Login' | 'App started';
  endDate: string;
  endTime: string;
  endType: 'Signed out' | 'Auto sign-out' | 'Session expired' | 'Not closed';
  duration: string;
  lastActivityTime: string;
}

export interface MonthlyAttendanceReportResponse {
  meta: {
    organisationName: string;
    month: string;
    generatedAtIst: string;
    generatedBy: string;
    shiftSettings: {
      shiftStart: string;
      lateAfter: string;
      earlyBefore: string;
      shiftEnd: string;
    };
    weekOffDays: string[];
    truncated: boolean;
    hasAttendanceRecords: boolean;
  };
  summary: MonthlyAttendanceSummaryRow[];
  daily: MonthlyAttendanceDailyRow[];
  sessions: MonthlyAttendanceSessionRow[];
  loginHistory: MonthlyAttendanceLoginRow[];
}

export async function logoutUser(
  reason: 'sign_out' | 'session_expired' | 'auto_inactivity' | 'app_closed' = 'sign_out'
): Promise<void> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1500);
  try {
    await fetch(apiUrl('/api/v1/auth/logout'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ reason }),
      signal: controller.signal,
    });
  } catch {
    // Never block or fail web logout if the request errors or times out
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchMonthlyAttendanceReport(filters: {
  month: string;
  userId?: string;
}): Promise<MonthlyAttendanceReportResponse> {
  const params = new URLSearchParams();
  params.set('month', filters.month);
  if (filters.userId) params.set('userId', filters.userId);

  const response = await fetch(
    apiUrl(`/api/v1/attendance/monthly-report?${params.toString()}`),
    { headers: getAuthHeaders() }
  );
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to generate monthly attendance report');
  }
  return data.data;
}


export async function fetchTimesheets(filters?: { startDate?: string; endDate?: string; userId?: string }) {
  const params = new URLSearchParams();
  if (filters?.startDate) params.set('startDate', filters.startDate);
  if (filters?.endDate) params.set('endDate', filters.endDate);
  if (filters?.userId) params.set('userId', filters.userId);

  const response = await fetch(apiUrl(`/api/v1/attendance/timesheets?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch timesheets');
  }
  return data.data;
}


export interface SystemEventItem {
  _id: string;
  computerId?: {
    _id: string;
    computerName: string;
    machineGuid: string;
    osPlatform: string;
  };
  userId?: {
    _id: string;
    name: string;
    email: string;
    department?: string;
  };
  eventType:
    | 'startup'
    | 'shutdown'
    | 'lock'
    | 'unlock'
    | 'sleep'
    | 'wake'
    | 'power_plugged'
    | 'power_unplugged'
    | 'battery_low';
  eventTimestamp: string;
  details?: {
    batteryPercent?: number;
    isPlugged?: boolean;
    powerSource?: 'AC' | 'Battery';
    bootTime?: string;
    uptimeSeconds?: number;
    notes?: string;
  };
}

export interface SystemEventStatsResponse {
  summary: {
    startupsToday: number;
    locksToday: number;
    sleepsToday: number;
    totalEventsToday: number;
  };
  powerOverview: {
    onACCount: number;
    onBatteryCount: number;
    totalMonitored: number;
  };
  sessionOverview: {
    lockedCount: number;
    unlockedCount: number;
  };
}

export async function fetchSystemEvents(filters?: {
  from?: string;
  to?: string;
  userId?: string;
  computerId?: string;
  eventType?: string;
  search?: string;
  limit?: number;
}): Promise<SystemEventItem[]> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.computerId) params.set('computerId', filters.computerId);
  if (filters?.eventType) params.set('eventType', filters.eventType);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.limit) params.set('limit', String(filters.limit));

  const response = await fetch(apiUrl(`/api/v1/system-events?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch system events');
  }
  return data.data;
}


export async function fetchSystemEventStats(filters?: {
  from?: string;
  to?: string;
  userId?: string;
  eventType?: string;
  search?: string;
}): Promise<SystemEventStatsResponse> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.eventType) params.set('eventType', filters.eventType);
  if (filters?.search) params.set('search', filters.search);

  const qs = params.toString();
  const response = await fetch(apiUrl(qs ? `/api/v1/system-events/stats?${qs}` : '/api/v1/system-events/stats'), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch system event stats');
  }
  return data.data;
}


export interface TopApplicationItem {
  processName: string;
  appName: string;
  category: string;
  isProductive: boolean;
  activeDurationSeconds: number;
  windowTitlesCount: number;
}

export interface CategoryBreakdownItem {
  category: string;
  totalSeconds: number;
  count: number;
}

export interface TodayAppActivityResponse {
  date: string;
  summary: {
    totalAppTimeSeconds: number;
    productiveDurationSeconds: number;
    unproductiveDurationSeconds: number;
    productivityPercentage: number;
    uniqueAppsCount: number;
  };
  topApplications: TopApplicationItem[];
  categoryBreakdown: CategoryBreakdownItem[];
}

export interface AppActivityTimelineItem {
  _id: string;
  appName: string;
  processName: string;
  windowTitle: string;
  activeDurationSeconds: number;
  category: string;
  isProductive: boolean;
  lastActiveAt: string;
  userId?: {
    _id: string;
    name: string;
    email: string;
    department?: string;
  };
  computerId?: {
    _id: string;
    computerName: string;
    osPlatform: string;
  };
}

export async function fetchTodayAppActivity(
  dateOrFilters?:
    | string
    | {
        from?: string;
        to?: string;
        date?: string;
        userId?: string;
        category?: string;
        isProductive?: string;
        search?: string;
      },
  userId?: string
): Promise<TodayAppActivityResponse> {
  const params = new URLSearchParams();
  if (typeof dateOrFilters === 'string') {
    params.set('date', dateOrFilters);
    if (userId) params.set('userId', userId);
  } else if (dateOrFilters) {
    if (dateOrFilters.from) params.set('from', dateOrFilters.from);
    if (dateOrFilters.to) params.set('to', dateOrFilters.to);
    if (dateOrFilters.date) params.set('date', dateOrFilters.date);
    if (dateOrFilters.userId) params.set('userId', dateOrFilters.userId);
    if (dateOrFilters.category) params.set('category', dateOrFilters.category);
    if (dateOrFilters.isProductive) params.set('isProductive', dateOrFilters.isProductive);
    if (dateOrFilters.search) params.set('search', dateOrFilters.search);
  } else if (userId) {
    params.set('userId', userId);
  }

  const response = await fetch(apiUrl(`/api/v1/app-activity/today?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch app activity analytics');
  }
  return data.data;
}


export async function fetchAppActivityTimeline(filters?: {
  from?: string;
  to?: string;
  userId?: string;
  processName?: string;
  category?: string;
  isProductive?: string;
  search?: string;
  date?: string;
  limit?: number;
}): Promise<AppActivityTimelineItem[]> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.processName) params.set('processName', filters.processName);
  if (filters?.category) params.set('category', filters.category);
  if (filters?.isProductive) params.set('isProductive', filters.isProductive);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.date) params.set('date', filters.date);
  if (filters?.limit) params.set('limit', String(filters.limit));

  const response = await fetch(apiUrl(`/api/v1/app-activity/timeline?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch activity timeline');
  }
  return data.data;
}


// Phase 9: Browser Activity Tracking Types & APIs
export interface BrowserDomainItem {
  _id: string;
  domain: string;
  browserName: 'Google Chrome' | 'Microsoft Edge' | 'Mozilla Firefox' | 'Brave' | 'Other';
  pageTitle: string;
  category: string;
  isProductive: boolean;
  activeDurationSeconds: number;
  visitCount: number;
  lastActiveAt: string;
  userId?: {
    _id: string;
    name?: string;
    email: string;
    department?: string;
  };
  computerId?: {
    _id: string;
    computerName?: string;
    osPlatform?: string;
  };
}

export interface BrowserBreakdownItem {
  browserName: string;
  totalSeconds: number;
  count: number;
}

export interface TodayBrowserActivityResponse {
  date: string;
  summary: {
    totalBrowserTimeSeconds: number;
    productiveDurationSeconds: number;
    unproductiveDurationSeconds: number;
    productivityPercentage: number;
    uniqueDomainsCount: number;
  };
  topDomains: BrowserDomainItem[];
  categoryBreakdown: CategoryBreakdownItem[];
  browserBreakdown: BrowserBreakdownItem[];
}

export async function fetchTodayBrowserActivity(
  dateOrFilters?:
    | string
    | {
        from?: string;
        to?: string;
        date?: string;
        userId?: string;
        category?: string;
        browser?: string;
        search?: string;
      },
  userId?: string
): Promise<TodayBrowserActivityResponse> {
  const params = new URLSearchParams();
  if (typeof dateOrFilters === 'string') {
    params.set('date', dateOrFilters);
    if (userId) params.set('userId', userId);
  } else if (dateOrFilters) {
    if (dateOrFilters.from) params.set('from', dateOrFilters.from);
    if (dateOrFilters.to) params.set('to', dateOrFilters.to);
    if (dateOrFilters.date) params.set('date', dateOrFilters.date);
    if (dateOrFilters.userId) params.set('userId', dateOrFilters.userId);
    if (dateOrFilters.category) params.set('category', dateOrFilters.category);
    if (dateOrFilters.browser) params.set('browser', dateOrFilters.browser);
    if (dateOrFilters.search) params.set('search', dateOrFilters.search);
  } else if (userId) {
    params.set('userId', userId);
  }

  const response = await fetch(apiUrl(`/api/v1/browser-activity/today?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch browser activity summary');
  }
  return data.data;
}


export async function fetchBrowserActivityTimeline(filters?: {
  from?: string;
  to?: string;
  userId?: string;
  date?: string;
  category?: string;
  browser?: string;
  search?: string;
  limit?: number;
}): Promise<BrowserDomainItem[]> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.date) params.set('date', filters.date);
  if (filters?.category) params.set('category', filters.category);
  if (filters?.browser) params.set('browser', filters.browser);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.limit) params.set('limit', String(filters.limit));

  const response = await fetch(apiUrl(`/api/v1/browser-activity/timeline?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch browser activity timeline');
  }
  return data.data;
}


// Phase 10: Screenshot Types & APIs (REQ-009, REQ-010, REQ-034)
export interface ScreenshotItem {
  _id: string;
  organisationId: string;
  userId?: {
    _id: string;
    name?: string;
    email: string;
    department?: string;
  };
  computerId?: {
    _id: string;
    computerName?: string;
    osPlatform?: string;
  };
  date: string;
  timestamp: string;
  filePath: string;
  publicUrl?: string;
  storageProvider?: 'spaces' | 'local';
  signedUrl?: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  activeWindow: string;
  activeProcess: string;
  monitoringLevel: 'level_1' | 'level_2';
  isArchived: boolean;
  createdAt: string;
}

export interface ScreenshotsResponse {
  data: ScreenshotItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export async function fetchScreenshots(filters?: {
  userId?: string;
  from?: string;
  to?: string;
  date?: string;
  processName?: string;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<ScreenshotsResponse> {
  const params = new URLSearchParams();
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.date) params.set('date', filters.date);
  if (filters?.processName) params.set('processName', filters.processName);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.page) params.set('page', String(filters.page));
  if (filters?.limit) params.set('limit', String(filters.limit));

  const response = await fetch(apiUrl(`/api/v1/screenshots?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch screenshots');
  }
  return {
    data: data.data,
    pagination: data.pagination,
  };
}

export function getScreenshotImageUrl(id: string): string {
  const token = localStorage.getItem('workforce_access_token');
  return apiUrl(`/api/v1/screenshots/${id}/image?token=${encodeURIComponent(token || '')}`);
}

export async function deleteScreenshot(id: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/v1/screenshots/${id}`), {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to delete screenshot');
  }
}

// --------------------------------------------------------------------------
// Phase 11: Workforce Analytics & Reporting Services (REQ-030)
// --------------------------------------------------------------------------

export interface DailyTrendMetric {
  date: string;
  activeHours: number;
  idleHours: number;
  totalHours: number;
  employeeCount: number;
  productivityScore: number;
}

export interface AppCategoryMetric {
  category: string;
  durationSeconds: number;
  hours: number;
  percentage: number;
}

export interface TopAppMetric {
  processName: string;
  appName: string;
  category: string;
  isProductive: boolean;
  durationSeconds: number;
  hours: number;
  percentage: number;
}

export interface TopDomainMetric {
  domain: string;
  category: string;
  isProductive: boolean;
  durationSeconds: number;
  hours: number;
  visitCount: number;
  percentage: number;
}

export interface ReportSummary {
  period: {
    startDate: string;
    endDate: string;
  };
  metrics: {
    totalWorkSeconds: number;
    totalActiveSeconds: number;
    totalIdleSeconds: number;
    totalWorkHours: number;
    totalActiveHours: number;
    totalIdleHours: number;
    productivityRate: number;
    activeEmployees: number;
    totalEmployees: number;
    averageDailyActiveHours: number;
    averageDailyTotalHours: number;
  };
  dailyTrends: DailyTrendMetric[];
  appCategories: AppCategoryMetric[];
  topApps: TopAppMetric[];
  topDomains: TopDomainMetric[];
}

export interface EmployeeReport {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  designation: string;
  status: string;
  daysPresent: number;
  totalWorkHours: number;
  activeHours: number;
  idleHours: number;
  productivityScore: number;
  topApp: string;
  lastActiveAt?: string;
}

export async function fetchReportSummary(filters?: {
  from?: string;
  to?: string;
  startDate?: string;
  endDate?: string;
  userId?: string;
  department?: string;
  search?: string;
}): Promise<ReportSummary> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.startDate) params.set('startDate', filters.startDate);
  if (filters?.endDate) params.set('endDate', filters.endDate);
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.department) params.set('department', filters.department);
  if (filters?.search) params.set('search', filters.search);

  const response = await fetch(apiUrl(`/api/v1/reports/summary?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch workforce summary analytics');
  }
  return data.data;
}


export async function fetchEmployeeReports(filters?: {
  from?: string;
  to?: string;
  startDate?: string;
  endDate?: string;
  userId?: string;
  department?: string;
  role?: string;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<{ data: EmployeeReport[]; pagination: { total: number; page: number; limit: number; totalPages: number } }> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.startDate) params.set('startDate', filters.startDate);
  if (filters?.endDate) params.set('endDate', filters.endDate);
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.department) params.set('department', filters.department);
  if (filters?.role) params.set('role', filters.role);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.page) params.set('page', String(filters.page));
  if (filters?.limit) params.set('limit', String(filters.limit));

  const response = await fetch(apiUrl(`/api/v1/reports/employees?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch employee reports');
  }
  return {
    data: data.data,
    pagination: data.pagination,
  };
}

export async function exportReportCSV(filters: {
  type: 'timesheets' | 'employees' | 'applications' | 'browsing';
  from?: string;
  to?: string;
  startDate?: string;
  endDate?: string;
  userId?: string;
  department?: string;
  search?: string;
}): Promise<void> {
  const params = new URLSearchParams();
  params.set('type', filters.type);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.userId) params.set('userId', filters.userId);
  if (filters.department) params.set('department', filters.department);
  if (filters.search) params.set('search', filters.search);

  const response = await fetch(apiUrl(`/api/v1/reports/export/csv?${params.toString()}`), {
    headers: getAuthHeaders(),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => null);
    throw new Error(err?.message || 'Failed to generate CSV export');
  }

  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  const fromStr = filters.from || filters.startDate || 'all';
  const toStr = filters.to || filters.endDate || 'now';
  a.download = `${filters.type}_${fromStr}_to_${toStr}.csv`;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

// --------------------------------------------------------------------------
// Phase 12: Comprehensive Audit Logging Services (REQ-031)
// --------------------------------------------------------------------------

export interface AuditLogItem {
  id: string;
  actorName: string;
  actorEmail?: string;
  action: string;
  category: 'authentication' | 'user_management' | 'policy' | 'device' | 'monitoring' | 'security';
  severity: 'info' | 'warning' | 'critical';
  resourceType: string;
  resourceId?: string;
  description: string;
  details?: Record<string, any>;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
}

export interface AuditLogsResponse {
  data: AuditLogItem[];
  stats: {
    totalAllTime: number;
    info: number;
    warning: number;
    critical: number;
  };
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export async function fetchAuditLogs(filters?: {
  category?: string;
  severity?: string;
  action?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}): Promise<AuditLogsResponse> {
  const params = new URLSearchParams();
  if (filters?.category) params.set('category', filters.category);
  if (filters?.severity) params.set('severity', filters.severity);
  if (filters?.action) params.set('action', filters.action);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.startDate) params.set('startDate', filters.startDate);
  if (filters?.endDate) params.set('endDate', filters.endDate);
  if (filters?.page) params.set('page', String(filters.page));
  if (filters?.limit) params.set('limit', String(filters.limit));

  const response = await fetch(apiUrl(`/api/v1/audit-logs?${params.toString()}`), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch audit logs');
  }
  return {
    data: data.data,
    stats: data.stats,
    pagination: data.pagination,
  };
}

export async function exportAuditLogsCSV(filters?: {
  category?: string;
  severity?: string;
  startDate?: string;
  endDate?: string;
}): Promise<void> {
  const params = new URLSearchParams();
  if (filters?.category) params.set('category', filters.category);
  if (filters?.severity) params.set('severity', filters.severity);
  if (filters?.startDate) params.set('startDate', filters.startDate);
  if (filters?.endDate) params.set('endDate', filters.endDate);

  const response = await fetch(apiUrl(`/api/v1/audit-logs/export/csv?${params.toString()}`), {
    headers: getAuthHeaders(),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => null);
    throw new Error(err?.message || 'Failed to export audit logs CSV');
  }

  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = `audit-logs-export-${filters?.startDate || 'all'}-to-${filters?.endDate || 'now'}.csv`;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

// --------------------------------------------------------------------------
// Phase 14: Data Retention & Automated Purge Engine Services (REQ-033)
// --------------------------------------------------------------------------

export interface RetentionStatus {
  retentionDays: number;
  cutoffDate: string;
  counts: {
    screenshots: number;
    estimatedBytes: number;
    estimatedMb: number;
    systemEvents: number;
    appActivities: number;
    browserActivities: number;
  };
}

export interface PurgeResult {
  organisationId: string;
  organisationName: string;
  retentionDays: number;
  cutoffDate: string;
  purged: {
    screenshots: number;
    bytesFreed: number;
    mbFreed: number;
    systemEvents: number;
    appActivities: number;
    browserActivities: number;
  };
}

export async function fetchRetentionStatus(): Promise<RetentionStatus> {
  const response = await fetch(apiUrl('/api/v1/organisations/current/retention/status'), {
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to fetch retention diagnostics');
  }
  return data.data;
}


export async function triggerRetentionPurge(): Promise<PurgeResult> {
  const response = await fetch(apiUrl('/api/v1/organisations/current/retention/run'), {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to execute retention purge');
  }
  return data.data;
}







// --------------------------------------------------------------------------
// Platform Super Admin APIs (/api/v1/platform/*)
// --------------------------------------------------------------------------

export interface PlatformOverviewResponse {
  totals: {
    tenants: number;
    activeTenants: number;
    suspendedTenants: number;
    trialTenants: number;
    newTenantsLast30Days: number;
    totalUsers: number;
    activeEmployees: number;
    pairedDevices: number;
    devicesOnlineLast5m: number;
  };
  recentTenants: {
    id: string;
    org_id: string;
    org_name: string;
    location: string;
    org_type: string;
    admin_id: string | null;
    name: string;
    slug: string;
    plan: 'starter' | 'business' | 'enterprise';
    status: 'active' | 'suspended' | 'trial';
    limits: { maxUsers: number; maxDevices: number };
    counts: { users: number; devices: number };
    created_at: string | null;
    createdAt: string;
  }[];
  tenantsNearLimits: {
    id: string;
    org_id: string;
    org_name: string;
    location: string;
    org_type: string;
    admin_id: string | null;
    name: string;
    slug: string;
    plan: 'starter' | 'business' | 'enterprise';
    status: 'active' | 'suspended' | 'trial';
    limits: { maxUsers: number; maxDevices: number };
    counts: { users: number; devices: number };
    created_at: string | null;
    createdAt: string;
  }[];
}

export interface PlatformTenantRow {
  id: string;
  org_id: string;
  org_name: string;
  location: string;
  org_type: string;
  admin_id: string | null;
  name: string;
  slug: string;
  domain: string;
  plan: 'starter' | 'business' | 'enterprise';
  status: 'active' | 'suspended' | 'trial';
  limits: { maxUsers: number; maxDevices: number };
  counts: { users: number; devices: number };
  created_at: string | null;
  updated_at: string | null;
  createdAt: string;
  lastAdminLoginAt: string | null;
}

export interface PlatformTenantDetail extends PlatformTenantRow {
  counts: { users: number; devices: number; activeAdmins: number };
  updatedAt: string;
  recentAudit: {
    id: string;
    actorName: string;
    actorEmail?: string;
    action: string;
    category: string;
    severity: string;
    description: string;
    createdAt: string;
  }[];
}

export interface PlatformAdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'active' | 'inactive' | 'suspended';
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface PlatformAuditLogRow {
  id: string;
  tenant: { id: string; name: string; slug: string } | null;
  actorName: string;
  actorEmail: string;
  action: string;
  category: string;
  severity: 'info' | 'warning' | 'critical';
  resourceType: string;
  resourceId: string;
  description: string;
  createdAt: string;
}

export async function fetchPlatformOverview(): Promise<PlatformOverviewResponse> {
  const response = await fetch(apiUrl('/api/v1/platform/overview'), { headers: getAuthHeaders() });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to load platform overview');
  }
  return data.data;
}

export async function fetchPlatformTenants(params?: {
  search?: string;
  status?: string;
  plan?: string;
  page?: number;
  pageSize?: number;
  sort?: string;
  sortDir?: 'asc' | 'desc';
}): Promise<{ data: PlatformTenantRow[]; pagination: { total: number; page: number; pageSize: number; totalPages: number } }> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.status) qs.set('status', params.status);
  if (params?.plan) qs.set('plan', params.plan);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params?.sort) qs.set('sort', params.sort);
  if (params?.sortDir) qs.set('sortDir', params.sortDir);

  const response = await fetch(apiUrl(`/api/v1/platform/tenants?${qs.toString()}`), { headers: getAuthHeaders() });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to load tenants');
  }
  return { data: data.data, pagination: data.pagination };
}

export async function createPlatformTenant(payload: {
  org_name: string;
  org_id: string;
  location?: string;
  org_type?: string;
  name?: string;
  slug?: string;
  domain?: string;
  plan: 'starter' | 'business' | 'enterprise';
  limits?: { maxUsers: number; maxDevices: number };
  admin: { fullName: string; email: string };
  tempPassword?: string;
}): Promise<{ tenant: PlatformTenantRow; admin: PlatformAdminUser; temporaryPassword: string }> {
  const response = await fetch(apiUrl('/api/v1/platform/tenants'), {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to create tenant');
  }
  return data.data;
}

export async function fetchPlatformTenantDetail(id: string): Promise<PlatformTenantDetail> {
  const response = await fetch(apiUrl(`/api/v1/platform/tenants/${id}`), { headers: getAuthHeaders() });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to load tenant details');
  }
  return data.data;
}

export async function updatePlatformTenant(
  id: string,
  payload: {
    org_name?: string;
    name?: string;
    location?: string;
    org_type?: string;
    domain?: string;
    plan?: 'starter' | 'business' | 'enterprise';
    status?: 'active' | 'suspended';
    limits?: { maxUsers?: number; maxDevices?: number };
  }
): Promise<PlatformTenantRow> {
  const response = await fetch(apiUrl(`/api/v1/platform/tenants/${id}`), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update tenant');
  }
  return data.data;
}

export async function fetchPlatformTenantAdmins(tenantId: string): Promise<PlatformAdminUser[]> {
  const response = await fetch(apiUrl(`/api/v1/platform/tenants/${tenantId}/admins`), { headers: getAuthHeaders() });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to load tenant admins');
  }
  return data.data;
}

export async function createPlatformTenantAdmin(
  tenantId: string,
  payload: { fullName: string; email: string; tempPassword?: string }
): Promise<{ admin: PlatformAdminUser; temporaryPassword: string }> {
  const response = await fetch(apiUrl(`/api/v1/platform/tenants/${tenantId}/admins`), {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to create tenant admin');
  }
  return data.data;
}

export async function resetPlatformTenantAdminPassword(
  tenantId: string,
  userId: string
): Promise<{ temporaryPassword: string }> {
  const response = await fetch(apiUrl(`/api/v1/platform/tenants/${tenantId}/admins/${userId}/reset-password`), {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({}),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to reset password');
  }
  return data.data;
}

export async function updatePlatformTenantAdminStatus(
  tenantId: string,
  userId: string,
  status: 'active' | 'inactive' | 'suspended'
): Promise<void> {
  const response = await fetch(apiUrl(`/api/v1/platform/tenants/${tenantId}/admins/${userId}`), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify({ status }),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update admin status');
  }
}

export async function fetchPlatformAdmins(): Promise<PlatformAdminUser[]> {
  const response = await fetch(apiUrl('/api/v1/platform/admins'), { headers: getAuthHeaders() });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to load platform admins');
  }
  return data.data;
}

export async function createPlatformAdmin(payload: {
  fullName: string;
  email: string;
  tempPassword?: string;
}): Promise<{ admin: PlatformAdminUser; temporaryPassword: string }> {
  const response = await fetch(apiUrl('/api/v1/platform/admins'), {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to create platform admin');
  }
  return data.data;
}

export async function updatePlatformAdminStatus(
  userId: string,
  status: 'active' | 'inactive' | 'suspended'
): Promise<void> {
  const response = await fetch(apiUrl(`/api/v1/platform/admins/${userId}`), {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify({ status }),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to update platform admin status');
  }
}

export interface NotificationItem {
  id: string;
  type: 'EXTENDED_IDLE' | string;
  employeeId?: string;
  employeeName: string;
  idleMinutes: number;
  message?: string;
  createdAt: string;
  readAt?: string | null;
}

export interface NotificationsResponse {
  notifications: NotificationItem[];
  unreadCount: number;
}

export async function fetchNotifications(params?: {
  unread?: boolean;
  limit?: number;
}): Promise<NotificationsResponse> {
  const qs = new URLSearchParams();
  if (params?.unread) qs.set('unread', 'true');
  if (params?.limit) qs.set('limit', String(params.limit));
  const queryStr = qs.toString();

  const response = await fetch(
    apiUrl(queryStr ? `/api/v1/notifications?${queryStr}` : '/api/v1/notifications'),
    { headers: getAuthHeaders() }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.success) {
    const err = new Error(data?.message || 'Failed to fetch notifications') as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  const rawList: any[] = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.data?.notifications)
    ? data.data.notifications
    : Array.isArray(data.notifications)
    ? data.notifications
    : [];

  const notifications: NotificationItem[] = rawList.map((n) => ({
    id: String(n.id || n._id),
    type: n.type || 'EXTENDED_IDLE',
    employeeId: n.employeeId ? String(n.employeeId) : undefined,
    employeeName: n.employeeName || 'Employee',
    idleMinutes: Number(n.idleMinutes || 0),
    message: n.message,
    createdAt: n.createdAt,
    readAt: n.readAt ?? null,
  }));

  const unreadCount = Number(
    data.unreadCount ?? data.data?.unreadCount ?? data.meta?.unreadCount ?? 0
  );

  return { notifications, unreadCount };
}

export async function markNotificationRead(id: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/v1/notifications/${id}/read`), {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.success) {
    const err = new Error(data?.message || 'Failed to mark notification as read') as Error & { status?: number };
    err.status = response.status;
    throw err;
  }
}

export async function markAllNotificationsRead(): Promise<void> {
  const response = await fetch(apiUrl('/api/v1/notifications/read-all'), {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.success) {
    const err = new Error(data?.message || 'Failed to mark all notifications as read') as Error & { status?: number };
    err.status = response.status;
    throw err;
  }
}

export async function dismissNotification(id: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/v1/notifications/${id}/dismiss`), {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.success) {
    const err = new Error(data?.message || 'Failed to dismiss notification') as Error & { status?: number };
    err.status = response.status;
    throw err;
  }
}

export async function clearAllNotifications(): Promise<void> {
  const response = await fetch(apiUrl('/api/v1/notifications/clear-all'), {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.success) {
    const err = new Error(data?.message || 'Failed to clear notifications') as Error & { status?: number };
    err.status = response.status;
    throw err;
  }
}

export async function fetchPlatformAuditLogs(params?: {
  tenant?: string;
  action?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ data: PlatformAuditLogRow[]; pagination: { total: number; page: number; pageSize: number; totalPages: number } }> {
  const qs = new URLSearchParams();
  if (params?.tenant) qs.set('tenant', params.tenant);
  if (params?.action) qs.set('action', params.action);
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.search) qs.set('search', params.search);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.pageSize) qs.set('pageSize', String(params.pageSize));

  const response = await fetch(apiUrl(`/api/v1/platform/audit-logs?${qs.toString()}`), { headers: getAuthHeaders() });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'Failed to load platform audit logs');
  }
  return { data: data.data, pagination: data.pagination };
}
