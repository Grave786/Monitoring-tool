import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, FileSpreadsheet, FileText, AlertCircle, Clock, Loader2 } from 'lucide-react';
import {
  fetchMonthlyAttendanceReport,
  MonthlyAttendanceDailyRow,
  MonthlyAttendanceReportResponse,
} from '../../services/api';
import { EmployeeSelect } from '../common/EmployeeSelect';
import { useEmployees } from '../common/useEmployees';
import { getIstTodayStr } from '../common/FilterBar';

interface MonthlyExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ExportFormat = 'excel' | 'csv';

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

function formatDurationHHMM(seconds: number): string {
  const totalMins = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getSortedDailyRows(report: MonthlyAttendanceReportResponse): MonthlyAttendanceDailyRow[] {
  return [...report.daily].sort(
    (a, b) => a.date.localeCompare(b.date) || a.employeeName.localeCompare(b.employeeName)
  );
}

function resolveLoginDisplay(row: MonthlyAttendanceDailyRow): string {
  return row.loginTimeDisplay || row.firstLoginTime || '-';
}

function resolveLogoutDisplay(row: MonthlyAttendanceDailyRow): string {
  if (
    !row.logoutTimeDisplay ||
    row.logoutStatus === 'Not recorded' ||
    row.logoutStatus === 'Still active'
  ) {
    return '-';
  }
  return row.logoutTimeDisplay;
}

function resolveEarlyOutDisplay(row: MonthlyAttendanceDailyRow): string {
  if (resolveLogoutDisplay(row) === '-') return '-';
  return row.earlyOutFormatted && row.earlyOutFormatted !== '-' ? row.earlyOutFormatted : '-';
}

function buildCsvContent(report: MonthlyAttendanceReportResponse): string {
  const headers = [
    'Date',
    'Employee Name',
    'Email',
    'First Login',
    'Last Logout',
    'Early Out',
    'Total Work Hours',
    'Total Idle',
  ];

  const rows = getSortedDailyRows(report).map((r) =>
    [
      escapeCsvCell(r.dateFormatted || r.date),
      escapeCsvCell(r.employeeName),
      escapeCsvCell(r.employeeEmail),
      escapeCsvCell(resolveLoginDisplay(r)),
      escapeCsvCell(resolveLogoutDisplay(r)),
      escapeCsvCell(resolveEarlyOutDisplay(r)),
      escapeCsvCell(r.totalDurationHHMM || formatDurationHHMM(r.totalDurationSeconds || 0)),
      escapeCsvCell(r.idleHHMM || formatDurationHHMM(r.idleSeconds || 0)),
    ].join(',')
  );

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

function xmlCell(value: unknown, styleId?: string): string {
  const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : '';
  return `<Cell${styleAttr}><Data ss:Type="String">${escapeXml(sanitizeCell(value))}</Data></Cell>`;
}

function xmlDateCell(yyyyMmDd: string, styleId: string): string {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) {
    return xmlCell('', styleId);
  }
  return `<Cell ss:StyleID="${styleId}"><Data ss:Type="DateTime">${yyyyMmDd}T00:00:00.000</Data></Cell>`;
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

function buildSpreadsheetMlWorkbook(report: MonthlyAttendanceReportResponse): string {
  const sortedRows = getSortedDailyRows(report);

  const summaryRows = sortedRows.map((r) => [
    xmlDateCell(r.date, 'DateCell'),
    xmlCell(r.employeeName),
    xmlCell(r.employeeEmail),
    xmlCell(resolveLoginDisplay(r)),
    xmlCell(resolveLogoutDisplay(r)),
    xmlCell(resolveEarlyOutDisplay(r)),
    xmlCell(r.totalDurationHHMM || formatDurationHHMM(r.totalDurationSeconds || 0)),
    xmlCell(r.idleHHMM || formatDurationHHMM(r.idleSeconds || 0)),
  ]);

  const summarySheet = buildWorksheetXml(
    'Summary',
    [95, 150, 190, 95, 95, 85, 110, 90],
    [
      'Date',
      'Employee Name',
      'Email',
      'First Login',
      'Last Logout',
      'Early Out',
      'Total Work Hours',
      'Total Idle',
    ],
    summaryRows,
    true
  );

  const dailyRows = sortedRows.map((r) => [
    xmlDateCell(r.date, 'DateCell'),
    xmlCell(r.employeeName),
    xmlCell(r.employeeEmail),
    xmlCell(resolveLoginDisplay(r)),
    xmlCell(resolveLogoutDisplay(r)),
    xmlCell(r.idleHHMM || formatDurationHHMM(r.idleSeconds || 0)),
  ]);

  const dailySheet = buildWorksheetXml(
    'Daily Attendance',
    [95, 150, 190, 95, 95, 90],
    ['Date', 'Employee Name', 'Email', 'Login Time', 'Logout Time', 'Total Idle'],
    dailyRows,
    true
  );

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
      [xmlCell('Logout Status: Logged out'), xmlCell('Employee clocked out on the same IST calendar day as clock-in.')],
      [xmlCell('Logout Status: Next day'), xmlCell('Employee clocked out on a later IST calendar date than clock-in.')],
      [xmlCell('Logout Status: Not recorded'), xmlCell('No clock-out recorded on a past day.')],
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
    <Style ss:ID="DateCell"><NumberFormat ss:Format="dd-mmm-yyyy"/></Style>
  </Styles>
  ${summarySheet}
  ${dailySheet}
  ${infoSheet}
</Workbook>`;
}

export const MonthlyExportModal: React.FC<MonthlyExportModalProps> = ({ isOpen, onClose }) => {
  const currentMonthIst = getIstTodayStr().slice(0, 7);
  const [month, setMonth] = useState(currentMonthIst);
  const [userId, setUserId] = useState('');
  const [format, setFormat] = useState<ExportFormat>('excel');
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

      if (!report.meta.hasAttendanceRecords && report.daily.length === 0) {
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
          ? buildSpreadsheetMlWorkbook(report)
          : buildCsvContent(report);

      const mime =
        format === 'excel'
          ? 'application/vnd.ms-excel;charset=utf-8;'
          : 'text/csv;charset=utf-8;';
      const ext = format === 'excel' ? 'xls' : 'csv';

      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance_${sanitizeFilenamePart(month)}_${empSlug}.${ext}`;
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
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800">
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
                CSV
              </button>
            </div>
          </div>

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
