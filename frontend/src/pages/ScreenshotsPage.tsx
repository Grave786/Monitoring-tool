import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  fetchScreenshots,
  deleteScreenshot,
  getScreenshotImageUrl,
  ScreenshotItem,
  User,
} from '../services/api';
import {
  FilterResetButton,
  TableSearchInput,
  FilterEmptyState,
  FilterErrorBanner,
  getIstTodayStr,
  shiftIstDate,
  getDaysInRange,
  useDebouncedValue,
  useSharedFilters,
} from '../components/common/FilterBar';
import { PageHeader } from '../components/common/PageHeader';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { DateRangeFilter } from '../components/common/DateRangeFilter';
import { EmployeeSelect } from '../components/common/EmployeeSelect';
import { useEmployees } from '../components/common/useEmployees';
import {
  Camera,
  RefreshCw,
  Eye,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Maximize2,
  HardDrive,
  CheckCircle2,
  Download,
} from 'lucide-react';

export const ScreenshotsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [sharedFilters, setSharedFilters, resetSharedFilters] = useSharedFilters();
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [activeModalItem, setActiveModalItem] = useState<ScreenshotItem | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'filmstrip'>('grid');

  const selectedUserId = sharedFilters.userId;
  const debouncedSearch = useDebouncedValue(search, 400);
  const rangeDays = getDaysInRange(sharedFilters.from, sharedFilters.to);
  const isRangeValid =
    Boolean(sharedFilters.from && sharedFilters.to) &&
    sharedFilters.from <= sharedFilters.to &&
    rangeDays <= 7;

  const handleResetAll = () => {
    resetSharedFilters();
    setSearch('');
    setPage(1);
  };

  // Shared employees list
  const { employees: users } = useEmployees();

  // Fetch screenshots
  const { data: screenshotData, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ['screenshots', selectedUserId, sharedFilters.from, sharedFilters.to, debouncedSearch, page],
    queryFn: () =>
      fetchScreenshots({
        userId: selectedUserId || undefined,
        from: sharedFilters.from,
        to: sharedFilters.to,
        search: debouncedSearch || undefined,
        page,
        limit: 24,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
    refetchInterval: 10000,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteScreenshot(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['screenshots'] });
      setActiveModalItem(null);
    },
  });

  const screenshots = screenshotData?.data || [];
  const pagination = screenshotData?.pagination || { total: 0, page: 1, limit: 24, totalPages: 1 };

  const formatTimestamp = (dateString: string) => {
    const d = new Date(dateString);
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const selectedUser = users.find((u: User) => (u._id || u.id) === selectedUserId);

  // Lightbox Next/Prev navigation
  const currentIndex = activeModalItem
    ? screenshots.findIndex((s) => s._id === activeModalItem._id)
    : -1;

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (currentIndex > 0) {
      setActiveModalItem(screenshots[currentIndex - 1]);
    }
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (currentIndex < screenshots.length - 1) {
      setActiveModalItem(screenshots[currentIndex + 1]);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        icon={<Camera className="w-6 h-6" />}
        iconContainerClassName="bg-gradient-to-tr from-cyan-600/30 to-blue-500/20 border-cyan-500/30 text-cyan-400"
        title="Screenshots & Visual Activity"
        description="Automated visual captures with local WebP compression (REQ-009). Screenshots are kept for 7 days."
        badge={
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center gap-1 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            Level 2 Monitoring
          </span>
        }
      />

      {/* Filter Toolbar */}
      <FilterToolbar
        actions={
          <>
            <FilterResetButton onReset={handleResetAll} />

            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-slate-300 hover:text-white text-xs font-medium transition-colors shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-cyan-400' : ''}`} />
              Refresh
            </button>
          </>
        }
      >
        <DateRangeFilter
          from={sharedFilters.from}
          to={sharedFilters.to}
          preset={sharedFilters.preset}
          maxRangeDays={7}
          rangeHint="Screenshots are kept for 7 days"
          onChange={({ from, to, preset }) => {
            setSharedFilters((prev) => ({ ...prev, from, to, preset }));
            setPage(1);
          }}
        />
        <EmployeeSelect
          value={selectedUserId}
          onChange={(userId) => {
            setSharedFilters((prev) => ({ ...prev, userId }));
            setPage(1);
          }}
        />
      </FilterToolbar>

      {rangeDays > 7 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          <span>Screenshots are kept for 7 days. Please select a range of up to 7 days.</span>
          <button
            type="button"
            onClick={() => {
              const t = getIstTodayStr();
              setSharedFilters((prev) => ({ ...prev, from: shiftIstDate(t, -6), to: t, preset: 'last7' }));
              setPage(1);
            }}
            className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-white hover:bg-slate-800"
          >
            Switch to Last 7 days
          </button>
        </div>
      )}

      <FilterErrorBanner error={error} onRetry={() => refetch()} />

      {/* KPI & Storage Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Captures */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-xs font-medium">Total Captures Today</span>
            <Camera className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-xl font-bold text-white tracking-tight">{pagination.total}</div>
          <div className="text-[11px] text-slate-500 mt-1">Across active workstations</div>
        </div>

        {/* Compression Engine */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-xs font-medium">Compression Format</span>
            <HardDrive className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-emerald-400 tracking-tight">WebP / 75Q</div>
          <div className="text-[11px] text-slate-500 mt-1">~15-40 KB per capture (REQ-009)</div>
        </div>

        {/* Policy Check */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-xs font-medium">Monitoring Policy</span>
            <ShieldCheck className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-xl font-bold text-white tracking-tight">Level 2 Active</div>
          <div className="text-[11px] text-slate-500 mt-1">Interval: 300s (REQ-010)</div>
        </div>

        {/* Storage Isolation */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-xs font-medium">Tenant Storage</span>
            <CheckCircle2 className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl font-bold text-purple-400 tracking-tight">Isolated Scope</div>
          <div className="text-[11px] text-slate-500 mt-1">Token-guarded delivery (REQ-034)</div>
        </div>
      </div>

      {/* Filter and View Mode Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-1.5 p-1 bg-slate-900/90 rounded-xl border border-slate-800">
          <button
            onClick={() => setViewMode('grid')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'grid'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Visual Gallery
          </button>
          <button
            onClick={() => setViewMode('filmstrip')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'filmstrip'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Filmstrip List
          </button>
        </div>

        <TableSearchInput
          value={search}
          onChange={(s) => {
            setSearch(s);
            setPage(1);
          }}
          placeholder="Search employee, app, or window title..."
          className="w-full sm:w-72"
        />
      </div>

      {/* Screenshots Main Gallery */}
      {isLoading ? (
        <div className="p-16 rounded-2xl bg-slate-900/40 border border-slate-800/80 text-center text-xs text-slate-400">
          Loading screenshots...
        </div>
      ) : screenshots.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/40 border border-slate-800/80 text-center">
          <Camera className="w-12 h-12 text-slate-600 mx-auto mb-2" />
          <FilterEmptyState
            onReset={handleResetAll}
            message={
              selectedUser
                ? `No records for the selected filters (${selectedUser.name}).`
                : 'No records for the selected filters'
            }
          />
        </div>
      ) : viewMode === 'grid' ? (
        /* Visual Cards Grid View */
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {screenshots.map((s) => {
            const employeeName = s.userId?.name || 'Vishesh Sharma';
            const imageUrl = s.publicUrl || s.signedUrl || getScreenshotImageUrl(s._id);

            return (
              <div
                key={s._id}
                className="group rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/50 overflow-hidden transition-all shadow-md flex flex-col"
              >
                {/* Image Thumbnail Container */}
                <div
                  onClick={() => setActiveModalItem(s)}
                  className="relative aspect-video bg-slate-950 cursor-pointer overflow-hidden flex items-center justify-center border-b border-slate-800/80"
                >
                  <img
                    src={imageUrl}
                    alt={s.activeWindow}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <span className="p-2 rounded-full bg-slate-900/90 text-cyan-400 border border-cyan-500/40 shadow-lg">
                      <Maximize2 className="w-4 h-4" />
                    </span>
                  </div>

                  {/* Top pill badges */}
                  <div className="absolute top-2 left-2 flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-slate-950/80 text-slate-200 border border-slate-700/80 backdrop-blur-sm">
                      {formatTimestamp(s.timestamp)}
                    </span>
                  </div>

                  <div className="absolute top-2 right-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-cyan-950/80 text-cyan-300 border border-cyan-700/80 backdrop-blur-sm">
                      {s.activeProcess}
                    </span>
                  </div>
                </div>

                {/* Card Meta Content */}
                <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white truncate" title={s.activeWindow}>
                      {s.activeWindow}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-1">
                      <div className="w-4 h-4 rounded-full bg-slate-800 flex items-center justify-center text-[9px] font-bold text-cyan-400">
                        {employeeName.charAt(0).toUpperCase()}
                      </div>
                      <span className="truncate">{employeeName}</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-500 font-mono">
                    <span>
                      {s.width}x{s.height} • {formatFileSize(s.fileSizeBytes)}
                    </span>
                    <button
                      onClick={() => setActiveModalItem(s)}
                      className="text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1"
                    >
                      <Eye className="w-3 h-3" /> View
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Timeline Filmstrip View */
        <div className="space-y-3">
          {screenshots.map((s) => {
            const employeeName = s.userId?.name || 'Vishesh Sharma';
            const imageUrl = s.publicUrl || s.signedUrl || getScreenshotImageUrl(s._id);

            return (
              <div
                key={s._id}
                onClick={() => setActiveModalItem(s)}
                className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-24 h-16 rounded-lg bg-slate-950 overflow-hidden shrink-0 border border-slate-800">
                    <img src={imageUrl} alt={s.activeWindow} className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white truncate">{s.activeWindow}</span>
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-cyan-950 text-cyan-300 border border-cyan-800">
                        {s.activeProcess}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2">
                      <span>{employeeName}</span>
                      <span>•</span>
                      <span>{s.computerId?.computerName || 'Staff PC'}</span>
                      <span>•</span>
                      <span>{formatFileSize(s.fileSizeBytes)}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xs font-mono font-medium text-white">{formatTimestamp(s.timestamp)}</div>
                  <div className="text-[10px] text-cyan-400 font-mono mt-0.5">
                    {s.width}x{s.height}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Bar */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-4 border-t border-slate-800 text-xs text-slate-400">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} captures)
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page <= 1}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => setPage(Math.min(pagination.totalPages, page + 1))}
              disabled={page >= pagination.totalPages}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Interactive Fullscreen Lightbox Modal */}
      {activeModalItem && (
        <div
          onClick={() => setActiveModalItem(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 lg:p-8 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl max-h-[92vh] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <Camera className="w-5 h-5 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate">{activeModalItem.activeWindow}</h3>
                  <p className="text-[11px] text-slate-400 font-mono">
                    {activeModalItem.activeProcess} • {activeModalItem.userId?.name || 'Vishesh Sharma'} •{' '}
                    {new Date(activeModalItem.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={activeModalItem.publicUrl || activeModalItem.signedUrl || getScreenshotImageUrl(activeModalItem._id)}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-lg bg-slate-800 border border-slate-700 text-cyan-400 hover:text-cyan-300 transition"
                  title="Download screenshot"
                >
                  <Download className="w-4 h-4" />
                </a>
                <button
                  onClick={() => deleteMutation.mutate(activeModalItem._id)}
                  disabled={deleteMutation.isPending}
                  className="p-2 rounded-lg bg-red-950/40 border border-red-800/60 text-red-400 hover:text-red-300 transition"
                  title="Delete screenshot"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setActiveModalItem(null)}
                  className="p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body: Image & Controls */}
            <div className="relative flex-1 bg-black flex items-center justify-center overflow-auto p-4 min-h-[420px]">
              {/* Prev / Next Buttons */}
              {currentIndex > 0 && (
                <button
                  onClick={handlePrev}
                  className="absolute left-4 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-900/80 border border-slate-700 text-white hover:bg-slate-800 transition shadow-xl"
                  title="Previous screenshot"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
              )}

              {currentIndex < screenshots.length - 1 && (
                <button
                  onClick={handleNext}
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-900/80 border border-slate-700 text-white hover:bg-slate-800 transition shadow-xl"
                  title="Next screenshot"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              )}

              <img
                src={activeModalItem.publicUrl || activeModalItem.signedUrl || getScreenshotImageUrl(activeModalItem._id)}
                alt={activeModalItem.activeWindow}
                className="max-h-[70vh] max-w-full object-contain rounded-lg shadow-2xl"
              />
            </div>

            {/* Modal Footer Info */}
            <div className="p-3.5 bg-slate-950/80 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
              <div className="flex items-center gap-4">
                <span>
                  Resolution: <strong className="text-white">{activeModalItem.width}x{activeModalItem.height}</strong>
                </span>
                <span>
                  Size: <strong className="text-white">{formatFileSize(activeModalItem.fileSizeBytes)}</strong>
                </span>
                <span>
                  Format: <strong className="text-white">{activeModalItem.mimeType}</strong>
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                Storage: {activeModalItem.filePath}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
