import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, FileSpreadsheet, FileText, AlertCircle, Clock, Loader2 } from 'lucide-react';
import {
  fetchMonthlyAttendanceReport,
  MonthlyAttendanceReportResponse,
} from '../../services/api';
import { EmployeeSelect } from '../common/EmployeeSelect';
import { useEmployees } from '../common/useEmployees';
import { getIstTodayStr } from '../common/FilterBar';

interface MonthlyExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ExportFormat = 'excel' | 'csv' | 'csv-sessions';

function sanitizeCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/^[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(val: unknown): string {
  const safe = sanitizeCell(val).replace(/"/g, '""');
  return `"${safe}"`;
}

function sanitizeFilenamePart(val: string): string {
  return val.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'all';
}

function formatDurationHm(seconds: number): string {
  const totalMins = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatDdMmmYyyy(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const dt = new Date(`${dateStr}T00:00:00.000+05:30`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
    .format(dt)
    .replace(/ /g, '-');
}

function buildCsvContent(report: MonthlyAttendanceReportResponse): string {
  const headers = [
    'Date',
    'Day',
    'Employee',
    'Email',
    'Status',
    'Clock-In Date',
    'Clock-In Time',
    'Clock-Out Date',
    'Clock-Out Time',
    'Clock-Out Status',
    'First App Login',
    'Last App Logout',
    'Sessions',
    'Total Session Duration',
    'Active Time',
    'Idle Time',
    'Idle %',
    'Productivity %',
    'Late',
    'Early Logout',
  ];

  const rows = report.daily.map((r) =>
    [
      escapeCsvCell(r.dateFormatted),
      escapeCsvCell(r.dayName),
      escapeCsvCell(r.employeeName),
      escapeCsvCell(r.employeeEmail),
      escapeCsvCell(r.status),
      escapeCsvCell(r.loginDate ? formatDdMmmYyyy(r.loginDate) : ''),
      escapeCsvCell(r.loginTimeDisplay || ''),
      escapeCsvCell(r.logoutDate ? formatDdMmmYyyy(r.logoutDate) : ''),
      escapeCsvCell(r.logoutTimeDisplay || ''),
      escapeCsvCell(r.logoutStatus || ''),
      escapeCsvCell(r.firstLoginTime || ''),
      escapeCsvCell(r.lastLogoutTime || ''),
      escapeCsvCell(r.sessionCount ?? 0),
      escapeCsvCell(r.sessionDurationFormatted || r.totalDurationFormatted),
      escapeCsvCell(r.activeFormatted),
      escapeCsvCell(r.idleFormatted),
      escapeCsvCell(`${r.idlePercentage ?? 0}%`),
      escapeCsvCell(`${r.productivityScore}%`),
      escapeCsvCell(r.isLate ? 'Yes' : 'No'),
      escapeCsvCell(r.isEarlyLogout ? 'Yes' : 'No'),
    ].join(',')
  );

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

function buildSessionsCsvContent(report: MonthlyAttendanceReportResponse): string {
  const headers = [
    'Employee',
    'Email',
    'Source',
    'Start Date',
    'Start Time (IST)',
    'Start Type',
    'End Date',
    'End Time (IST)',
    'End Type',
    'Duration',
    'Last Activity (IST)',
  ];

  const rows = (report.sessions || []).map((s) =>
    [
      escapeCsvCell(s.employee),
      escapeCsvCell(s.email),
      escapeCsvCell(s.source),
      escapeCsvCell(s.startDate ? formatDdMmmYyyy(s.startDate) : ''),
      escapeCsvCell(s.startTime),
      escapeCsvCell(s.startType),
      escapeCsvCell(s.endDate ? formatDdMmmYyyy(s.endDate) : ''),
      escapeCsvCell(s.endTime),
      escapeCsvCell(s.endType),
      escapeCsvCell(s.duration),
      escapeCsvCell(s.lastActivityTime),
    ].join(',')
  );

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

function xmlCell(value: unknown, styleId?: string, type: 'String' | 'Number' = 'String'): string {
  const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : '';
  if (type === 'Number' && typeof value === 'number' && Number.isFinite(value)) {
    return `<Cell${styleAttr}><Data ss:Type="Number">${value}</Data></Cell>`;
  }
  return `<Cell${styleAttr}><Data ss:Type="String">${escapeXml(sanitizeCell(value))}</Data></Cell>`;
}

function xmlDateCell(yyyyMmDd: string, styleId: string): string {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) {
    return xmlCell('', styleId);
  }
  return `<Cell ss:StyleID="${styleId}"><Data ss:Type="DateTime">${yyyyMmDd}T00:00:00.000</Data></Cell>`;
}

function xmlTimeCell(hhMm24: string, styleId: string): string {
  if (!hhMm24 || !/^\d{2}:\d{2}$/.test(hhMm24)) {
    return xmlCell('', styleId);
  }
  return `<Cell ss:StyleID="${styleId}"><Data ss:Type="DateTime">1899-12-31T${hhMm24}:00.000</Data></Cell>`;
}

function buildWorksheetXml(
  name: string,
  colWidths: number[],
  headerCells: string[],
  dataRows: string[][],
  enableAutoFilter: boolean = false
): string {
  const cols = colWidths.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join('');
  const headerRow = `<Row ss:StyleID="Header">${headerCells.map((h) => xmlCell(h, 'Header')).join('')}</Row>`;
  const bodyRows = dataRows.map((cells) => `<Row>${cells.join('')}</Row>`).join('');
  const totalRows = Math.max(1, dataRows.length + 1);
  const autoFilter = enableAutoFilter
    ? `<AutoFilter x:Range="R1C1:R${totalRows}C${headerCells.length}" xmlns="urn:schemas-microsoft-com:office:excel"/>`
    : '';

  return `<Worksheet ss:Name="${escapeXml(name)}">
    <Table>${cols}${headerRow}${bodyRows}</Table>
    ${autoFilter}
    <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
      <FreezePanes/>
      <FrozenNoSplit/>
      <SplitHorizontal>1</SplitHorizontal>
      <TopRowBottomPane>1</TopRowBottomPane>
      <ActivePane>2</ActivePane>
    </WorksheetOptions>
  </Worksheet>`;
}

function buildSpreadsheetMlWorkbook(
  report: MonthlyAttendanceReportResponse,
  includeLoginHistory: boolean
): string {
  const totals = report.summary.reduce(
    (acc, s) => {
      acc.present += s.daysPresent;
      acc.half += s.halfDays;
      acc.absent += s.absentDays;
      acc.late += s.lateCount;
      acc.early += s.earlyLogoutCount;
      acc.missingOut += s.missingLogoutDays || 0;
      acc.nextDayOut += s.nextDayLogoutDays || 0;
      acc.workSec += s.totalWorkSeconds;
      acc.activeSec += s.totalActiveSeconds;
      acc.idleSec += s.totalIdleSeconds;
      return acc;
    },
    {
      present: 0,
      half: 0,
      absent: 0,
      late: 0,
      early: 0,
      missingOut: 0,
      nextDayOut: 0,
      workSec: 0,
      activeSec: 0,
      idleSec: 0,
    }
  );

  const summaryRows = report.summary.map((s) => [
    xmlCell(s.name),
    xmlCell(s.email),
    xmlCell(s.role),
    xmlCell(s.workingDaysInMonth, undefined, 'Number'),
    xmlCell(s.daysPresent, undefined, 'Number'),
    xmlCell(s.halfDays, undefined, 'Number'),
    xmlCell(s.absentDays, undefined, 'Number'),
    xmlCell(s.lateCount, undefined, 'Number'),
    xmlCell(s.earlyLogoutCount, undefined, 'Number'),
    xmlCell(s.missingLogoutDays ?? 0, undefined, 'Number'),
    xmlCell(s.nextDayLogoutDays ?? 0, undefined, 'Number'),
    xmlCell(s.firstLoginDate ? `${formatDdMmmYyyy(s.firstLoginDate)} ${s.firstLoginTime}` : '—'),
    xmlCell(s.lastLogoutDate ? `${formatDdMmmYyyy(s.lastLogoutDate)} ${s.lastLogoutTime}` : '—'),
    xmlCell(s.totalWorkFormatted),
    xmlCell(s.totalWorkHours, undefined, 'Number'),
    xmlCell(s.totalActiveFormatted),
    xmlCell(s.totalActiveHours, undefined, 'Number'),
    xmlCell(s.totalIdleFormatted),
    xmlCell(s.totalIdleHours, undefined, 'Number'),
    xmlCell(s.avgDailyActiveFormatted),
    xmlCell(Number(((s.idlePercentage ?? 0) / 100).toFixed(4)), 'PercentCell', 'Number'),
    xmlCell(Number(((s.averageProductivity ?? 0) / 100).toFixed(4)), 'PercentCell', 'Number'),
    xmlCell(s.averageClockInIst),
    xmlCell(s.averageClockOutIst),
  ]);

  if (report.summary.length > 0) {
    summaryRows.push([
      xmlCell('TOTAL', 'Total'),
      xmlCell('', 'Total'),
      xmlCell('', 'Total'),
      xmlCell('', 'Total'),
      xmlCell(totals.present, 'Total', 'Number'),
      xmlCell(totals.half, 'Total', 'Number'),
      xmlCell(totals.absent, 'Total', 'Number'),
      xmlCell(totals.late, 'Total', 'Number'),
      xmlCell(totals.early, 'Total', 'Number'),
      xmlCell(totals.missingOut, 'Total', 'Number'),
      xmlCell(totals.nextDayOut, 'Total', 'Number'),
      xmlCell('', 'Total'),
      xmlCell('', 'Total'),
      xmlCell(formatDurationHm(totals.workSec), 'Total'),
      xmlCell(Number((totals.workSec / 3600).toFixed(2)), 'Total', 'Number'),
      xmlCell(formatDurationHm(totals.activeSec), 'Total'),
      xmlCell(Number((totals.activeSec / 3600).toFixed(2)), 'Total', 'Number'),
      xmlCell(formatDurationHm(totals.idleSec), 'Total'),
      xmlCell(Number((totals.idleSec / 3600).toFixed(2)), 'Total', 'Number'),
      xmlCell('', 'Total'),
      xmlCell('', 'Total'),
      xmlCell('', 'Total'),
      xmlCell('', 'Total'),
      xmlCell('', 'Total'),
    ]);
  }

  const summarySheet = buildWorksheetXml(
    'Summary',
    [135, 175, 85, 80, 65, 70, 65, 55, 70, 95, 95, 140, 140, 90, 80, 90, 80, 90, 80, 95, 65, 80, 95, 95],
    [
      'Employee',
      'Email',
      'Role',
      'Working Days',
      'Present',
      'Half Days',
      'Absent',
      'Late',
      'Early Out',
      'Missing Out',
      'Next-Day Out',
      'First Login (IST)',
      'Last Logout (IST)',
      'Total Work',
      'Work (Hrs)',
      'Total Active',
      'Active (Hrs)',
      'Total Idle',
      'Idle (Hrs)',
      'Avg Daily Active',
      'Idle %',
      'Avg Prod %',
      'Avg Clock-In',
      'Avg Clock-Out',
    ],
    summaryRows
  );

  const statusStyle = (st: string) =>
    st === 'Present'
      ? 'StatusPresent'
      : st === 'Half Day'
      ? 'StatusHalfDay'
      : st === 'Absent'
      ? 'StatusAbsent'
      : 'StatusWeekOff';

  const dailyRows = report.daily.map((d) => {
    const isWarnRow = d.logoutStatus === 'Not recorded' || d.logoutStatus === 'Next day';
    const rowStyle = isWarnRow ? 'WarnRow' : undefined;
    const dateStyle = isWarnRow ? 'DateCellWarn' : 'DateCell';
    const timeStyle = isWarnRow ? 'TimeCellWarn' : 'TimeCell';
    const percentStyle = isWarnRow ? 'PercentCellWarn' : 'PercentCell';

    return [
      xmlDateCell(d.date, dateStyle),
      xmlCell(d.dayName, rowStyle),
      xmlCell(d.employeeName, rowStyle),
      xmlCell(d.employeeEmail, rowStyle),
      xmlCell(d.status, statusStyle(d.status)),
      xmlDateCell(d.loginDate, dateStyle),
      xmlTimeCell(d.loginTime, timeStyle),
      xmlDateCell(d.logoutDate, dateStyle),
      xmlTimeCell(d.logoutTime, timeStyle),
      xmlCell(d.logoutStatus || '', rowStyle),
      xmlCell(d.firstLoginTime || '', rowStyle),
      xmlCell(d.lastLogoutTime || '', rowStyle),
      xmlCell(d.sessionCount ?? 0, rowStyle, 'Number'),
      xmlCell(d.sessionDurationFormatted || d.totalDurationFormatted, rowStyle),
      xmlCell(d.activeFormatted, rowStyle),
      xmlCell(d.idleFormatted, rowStyle),
      xmlCell(Number(((d.idlePercentage ?? 0) / 100).toFixed(4)), percentStyle, 'Number'),
      xmlCell(Number(((d.productivityScore ?? 0) / 100).toFixed(4)), percentStyle, 'Number'),
      xmlCell(d.isLate ? 'Yes' : 'No', rowStyle),
      xmlCell(d.isEarlyLogout ? 'Yes' : 'No', rowStyle),
    ];
  });

  const dailySheet = buildWorksheetXml(
    'Daily Attendance',
    [95, 50, 140, 175, 85, 95, 95, 95, 95, 100, 95, 115, 65, 115, 85, 85, 65, 90, 55, 80],
    [
      'Date',
      'Day',
      'Employee',
      'Email',
      'Status',
      'Clock-In Date',
      'Clock-In Time',
      'Clock-Out Date',
      'Clock-Out Time',
      'Clock-Out Status',
      'First App Login',
      'Last App Logout',
      'Sessions',
      'Total Session Duration',
      'Active Time',
      'Idle Time',
      'Idle %',
      'Productivity %',
      'Late',
      'Early Logout',
    ],
    dailyRows,
    true
  );

  const sessionRows = (report.sessions || []).map((s) => {
    const isNotClosed = s.endType === 'Not closed';
    const rowStyle = isNotClosed ? 'WarnRow' : undefined;
    const dateStyle = isNotClosed ? 'DateCellWarn' : 'DateCell';
    return [
      xmlCell(s.employee, rowStyle),
      xmlCell(s.email, rowStyle),
      xmlCell(s.source, rowStyle),
      xmlDateCell(s.startDate, dateStyle),
      xmlCell(s.startTime, rowStyle),
      xmlCell(s.startType, rowStyle),
      xmlDateCell(s.endDate, dateStyle),
      xmlCell(s.endTime, rowStyle),
      xmlCell(s.endType, rowStyle),
      xmlCell(s.duration, rowStyle),
      xmlCell(s.lastActivityTime, rowStyle),
    ];
  });

  const sessionsSheet = buildWorksheetXml(
    'Sessions',
    [140, 175, 70, 95, 95, 95, 95, 95, 110, 90, 145],
    [
      'Employee',
      'Email',
      'Source',
      'Start Date',
      'Start Time (IST)',
      'Start Type',
      'End Date',
      'End Time (IST)',
      'End Type',
      'Duration',
      'Last Activity (IST)',
    ],
    sessionRows,
    true
  );

  const loginRows = report.loginHistory.map((l) => [
    xmlCell(l.employeeName),
    xmlCell(l.employeeEmail),
    xmlCell(l.event),
    xmlDateCell(l.eventDate, 'DateCell'),
    xmlCell(l.eventTime),
    xmlCell(l.source),
    xmlCell(l.ipAddress),
  ]);

  const loginSheet = includeLoginHistory
    ? buildWorksheetXml(
        'Login History',
        [150, 185, 80, 95, 95, 80, 120],
        ['Employee', 'Email', 'Event', 'Date', 'Time (IST)', 'Source', 'IP Address'],
        loginRows
      )
    : '';

  const infoSheet = buildWorksheetXml(
    'Info',
    [200, 380],
    ['Property', 'Value'],
    [
      [xmlCell('Organisation'), xmlCell(report.meta.organisationName)],
      [xmlCell('Report Month'), xmlCell(report.meta.month)],
      [xmlCell('Generated At (IST)'), xmlCell(report.meta.generatedAtIst)],
      [xmlCell('Generated By'), xmlCell(report.meta.generatedBy)],
      [
        xmlCell('Shift Window (IST)'),
        xmlCell(`${report.meta.shiftSettings.shiftStart} to ${report.meta.shiftSettings.shiftEnd}`),
      ],
      [
        xmlCell('Late / Early Cutoffs (IST)'),
        xmlCell(`Late after ${report.meta.shiftSettings.lateAfter}, Early before ${report.meta.shiftSettings.earlyBefore}`),
      ],
      [xmlCell('Week-Off Days'), xmlCell(report.meta.weekOffDays.join(', '))],
      [xmlCell('Public Holidays'), xmlCell('Not configured (all non-week-off days counted as working days)')],
      [xmlCell('Clock-In / Clock-Out'), xmlCell('Attendance button events (marks Present / Half Day and measures shift attendance).')],
      [xmlCell('App Login / App Logout / App Started'), xmlCell('Authentication events when signing into or out of the desktop agent or web app, or opening the agent with Remember me.')],
      [xmlCell('Session End: Not closed'), xmlCell('No explicit sign-out was recorded before the next session or end of month; Last Activity (IST) is shown instead of an end time (row highlighted).')],
      [xmlCell('Clock-Out Status: Logged out'), xmlCell('Employee clocked out on the same IST calendar day as clock-in.')],
      [xmlCell('Logout Status: Next day'), xmlCell('Employee clocked out on a later IST calendar date than clock-in (row highlighted).')],
      [xmlCell('Logout Status: Not recorded'), xmlCell('No clock-out recorded on a past day (row highlighted).')],
      [xmlCell('Logout Status: Still active'), xmlCell('Employee is currently clocked in today.')],
      [xmlCell('Employee Cap Notice'), xmlCell(report.meta.truncated ? 'Capped at first 500 employees' : 'All matching employees included')],
    ]
  );

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="10"/></Style>
    <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E293B" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Total"><Font ss:Bold="1"/><Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/></Style>
    <Style ss:ID="DateCell"><NumberFormat ss:Format="dd-mmm-yyyy"/></Style>
    <Style ss:ID="TimeCell"><NumberFormat ss:Format="hh:mm AM/PM"/></Style>
    <Style ss:ID="PercentCell"><NumberFormat ss:Format="0%"/></Style>
    <Style ss:ID="WarnRow"><Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/></Style>
    <Style ss:ID="DateCellWarn"><Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/><NumberFormat ss:Format="dd-mmm-yyyy"/></Style>
    <Style ss:ID="TimeCellWarn"><Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/><NumberFormat ss:Format="hh:mm AM/PM"/></Style>
    <Style ss:ID="PercentCellWarn"><Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/><NumberFormat ss:Format="0%"/></Style>
    <Style ss:ID="StatusPresent"><Font ss:Bold="1" ss:Color="#065F46"/><Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/></Style>
    <Style ss:ID="StatusHalfDay"><Font ss:Bold="1" ss:Color="#92400E"/><Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/></Style>
    <Style ss:ID="StatusAbsent"><Font ss:Bold="1" ss:Color="#991B1B"/><Interior ss:Color="#FEE2E2" ss:Pattern="Solid"/></Style>
    <Style ss:ID="StatusWeekOff"><Font ss:Color="#374151"/><Interior ss:Color="#E5E7EB" ss:Pattern="Solid"/></Style>
  </Styles>
  ${summarySheet}
  ${dailySheet}
  ${sessionsSheet}
  ${loginSheet}
  ${infoSheet}
</Workbook>`;
}

export const MonthlyExportModal: React.FC<MonthlyExportModalProps> = ({ isOpen, onClose }) => {
  const currentMonthIst = getIstTodayStr().slice(0, 7);
  const [month, setMonth] = useState(currentMonthIst);
  const [userId, setUserId] = useState('');
  const [format, setFormat] = useState<ExportFormat>('excel');
  const [includeLoginHistory, setIncludeLoginHistory] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { employees } = useEmployees();

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const handleDownload = async () => {
    setError(null);
    if (!month || month > currentMonthIst) {
      setError('Please select the current month or a past month.');
      return;
    }

    setLoading(true);
    try {
      const report = await fetchMonthlyAttendanceReport({
        month,
        userId: userId || undefined,
      });

      if (!report.meta.hasAttendanceRecords && report.summary.length === 0) {
        setError('No attendance records for this month.');
        setLoading(false);
        return;
      }

      const selectedEmp = employees.find((e) => (e._id || e.id) === userId);
      const empSlug = selectedEmp
        ? sanitizeFilenamePart(selectedEmp.name || selectedEmp.email)
        : 'all';

      const content =
        format === 'excel'
          ? buildSpreadsheetMlWorkbook(report, includeLoginHistory)
          : format === 'csv-sessions'
          ? buildSessionsCsvContent(report)
          : buildCsvContent(report);

      const mime =
        format === 'excel'
          ? 'application/vnd.ms-excel;charset=utf-8;'
          : 'text/csv;charset=utf-8;';
      const ext = format === 'excel' ? 'xls' : 'csv';
      const prefix = format === 'csv-sessions' ? 'attendance_sessions' : 'attendance';

      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${prefix}_${sanitizeFilenamePart(month)}_${empSlug}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to prepare monthly attendance report.');
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div
      onClick={() => !loading && onClose()}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="monthly-export-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative space-y-5"
      >
        <button
          type="button"
          onClick={() => !loading && onClose()}
          aria-label="Close export modal"
          className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div>
          <h3 id="monthly-export-title" className="text-base font-bold text-white flex items-center gap-2">
            <Download className="w-5 h-5 text-emerald-400" />
            Export Monthly Attendance
          </h3>
          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-brand-400" />
            Times are in IST (Asia/Kolkata)
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Month</label>
            <input
              type="month"
              value={month}
              max={currentMonthIst}
              onChange={(e) => {
                setMonth(e.target.value);
                setError(null);
              }}
              className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-brand-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Employee</label>
            <EmployeeSelect value={userId} onChange={setUserId} className="w-full" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Format</label>
            <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => setFormat('excel')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition ${
                  format === 'excel'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition ${
                  format === 'csv'
                    ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Daily CSV
              </button>
              <button
                type="button"
                onClick={() => setFormat('csv-sessions')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition ${
                  format === 'csv-sessions'
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Sessions CSV
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeLoginHistory}
              onChange={(e) => setIncludeLoginHistory(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-brand-500 focus:ring-brand-500"
            />
            <span>Include login history sheet (Excel)</span>
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-2 text-xs text-red-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white hover:bg-slate-800 shrink-0"
              >
                Retry
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shadow-md transition disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Preparing report... the server may take up to a minute to wake up</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
