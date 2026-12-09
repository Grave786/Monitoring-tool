// TODO: Update these placeholders before public launch
export const SHOW_REGISTER = true;
export const LANDING_TAGLINE = 'Attendance, active time, and productivity insights for modern teams.';
export const LANDING_CONTACT_EMAIL = 'hello@requin-monitoring.example';
export const LANDING_COMPANY_NAME = 'Requin Solutions Pvt. Ltd.';

export const LANDING_FEATURES = [
  {
    title: 'Attendance & Shift Tracking',
    description:
      'Configurable IST shift windows with automatic late arrival and early checkout half-day rules.',
  },
  {
    title: 'Active vs Idle Time',
    description:
      'Distinguishes active keyboard and mouse work from idle periods using admin-configured thresholds.',
  },
  {
    title: 'Application & Website Activity',
    description:
      'Tracks foreground applications, window titles, and root browser domains across work sessions.',
  },
  {
    title: 'Productivity Scores',
    description:
      'Categorizes applications and domains so teams see productive focus time alongside non-work usage.',
  },
  {
    title: 'Policy-Controlled Screenshots',
    description:
      'Periodic captures available exclusively for Level 2 roles and automatically purged after 7 days.',
  },
  {
    title: 'Admin Controls & Audit Logs',
    description:
      'Custom roles, monitoring levels, retention policies, and an immutable audit trail of admin actions.',
  },
] as const;

export const LANDING_STEPS = [
  {
    step: '01',
    title: 'Install the desktop agent',
    description: 'Deploy the lightweight Windows desktop agent on employee workstations.',
  },
  {
    step: '02',
    title: 'Sign in and mark attendance',
    description: 'Employees sign in with their organisation account and start their shift with one click.',
  },
  {
    step: '03',
    title: 'View insights in the dashboard',
    description: 'Admins and managers monitor attendance, active hours, and reports in real time.',
  },
] as const;

export const LANDING_FAQS = [
  {
    q: 'What is tracked?',
    a: 'Depending on the assigned monitoring level, the agent records clock-in/clock-out attendance, active vs idle duration, foreground application names and window titles, root browser domains, system power/lock events, and—for Level 2 only—periodic screenshots.',
  },
  {
    q: 'Who can see the data?',
    a: 'All records are strictly scoped to your organisation. Admins, managers, and HR roles can view organisation-wide attendance and activity, while screenshot access is restricted to admins and managers.',
  },
  {
    q: 'How long is data kept?',
    a: 'Captured screenshots are automatically deleted after 7 days. Activity, browser, and system event logs follow the retention lifecycle configured by your organisation admin.',
  },
  {
    q: 'Does it log keystrokes?',
    a: 'No. The agent only checks whether keyboard or mouse input occurred to detect idle time; it never records keystrokes.',
  },
  {
    q: 'How do employees install the agent?',
    a: 'An administrator distributes the Windows installer package to employee machines. Once installed, employees sign in using the credentials created by their organisation admin.',
  },
] as const;
