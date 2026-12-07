import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchScreenshots,
  fetchUsersList,
  deleteScreenshot,
  getScreenshotImageUrl,
  ScreenshotItem,
  User,
} from '../services/api';
import {
  Camera,
  Search,
  RefreshCw,
  Users,
  Calendar,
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
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [page, setPage] = useState<number>(1);
  const [activeModalItem, setActiveModalItem] = useState<ScreenshotItem | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'filmstrip'>('grid');

  // Fetch employees list
  const { data: users = [] } = useQuery({
    queryKey: ['users-filter-list'],
    queryFn: () => fetchUsersList(),
  });

  // Fetch screenshots
  const { data: screenshotData, refetch, isFetching } = useQuery({
    queryKey: ['screenshots', selectedUserId, date, search, page],
    queryFn: () =>
      fetchScreenshots({
        userId: selectedUserId || undefined,
        date: date || undefined,
        search: search || undefined,
        page,
        limit: 24,
      }),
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
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-gradient-to-tr from-cyan-600/30 to-blue-500/20 border border-cyan-500/30 text-cyan-400">
                <Camera className="w-6 h-6" />
              </span>
              Screenshots & Visual Activity
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
              Level 2 Monitoring
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Automated visual captures with local WebP compression (REQ-009) and isolated tenant storage (REQ-034).
          </p>
        </div>

        {/* Global Toolbar */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Employee Wise Filter Dropdown */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg">
            <Users className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="text-xs font-medium text-slate-400">Employee:</span>
            <select
              value={selectedUserId}
              onChange={(e) => {
                setSelectedUserId(e.target.value);
                setPage(1);
              }}
              className="bg-transparent text-xs text-white font-medium focus:outline-none cursor-pointer"
            >
              <option value="" className="bg-slate-900 text-slate-300">
                All Employees ({users.length})
              </option>
              {users.map((u: User) => {
                const uid = u._id || u.id || '';
                return (
                  <option key={uid} value={uid} className="bg-slate-900 text-white">
                    {u.name} ({u.email})
                  </option>
                );
              })}
            </select>
            {selectedUserId && (
              <button
                onClick={() => setSelectedUserId('')}
                className="text-[10px] text-slate-400 hover:text-white px-1.5 py-0.5 rounded bg-slate-800"
                title="Clear employee filter"
              >
                Clear
              </button>
            )}
          </div>

          {/* Date Picker */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setPage(1);
              }}
              className="bg-transparent text-xs text-white focus:outline-none cursor-pointer"
            />
            {date ? (
              <button
                onClick={() => {
                  setDate('');
                  setPage(1);
                }}
                className="text-[10px] text-cyan-400 hover:text-cyan-300 font-medium px-1.5 py-0.5 rounded bg-slate-800 transition"
                title="View screenshots from all dates"
              >
                All Dates
              </button>
            ) : (
              <span className="text-[10px] text-emerald-400 font-medium bg-emerald-950/60 border border-emerald-800/40 px-1.5 py-0.5 rounded">
                All Dates
              </span>
            )}
          </div>

          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-slate-300 hover:text-white text-xs font-medium transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-cyan-400' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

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

      {/* Filter and Search Bar */}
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

        <div className="relative flex-1 sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Search window title or process..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 placeholder-slate-500 text-xs focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Screenshots Main Gallery */}
      {screenshots.length === 0 ? (
        <div className="p-16 rounded-2xl bg-slate-900/40 border border-slate-800/80 text-center">
          <Camera className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-white">No Screenshots Found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {selectedUser
              ? `No visual captures for ${selectedUser.name}${date ? ` on ${date}` : ''}. Verify their assigned device has Monitoring Level 2 enabled.`
              : `No visual captures recorded${date ? ` for ${date}` : ''}. Ensure devices are paired and set to Monitoring Level 2.`}
          </p>
          {date && (
            <button
              onClick={() => {
                setDate('');
                setPage(1);
              }}
              className="mt-4 px-3.5 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-xs font-semibold hover:bg-cyan-500/30 transition shadow-sm"
            >
              View All Historical Captures
            </button>
          )}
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
