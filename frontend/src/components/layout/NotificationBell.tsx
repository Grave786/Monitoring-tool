import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Clock, BellRing, X, Trash2, AlertCircle } from 'lucide-react';
import {
  clearAllNotifications,
  dismissNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NotificationItem,
  NotificationsResponse,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { DataViewModal, formatIstDateTime } from '../common/DataViewModal';

interface NotificationBellProps {
  currentPath?: string;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ currentPath }) => {
  const { user, token } = useAuth();
  const queryClient = useQueryClient();

  const [isOpen, setIsOpen] = useState(false);
  const [confirmingClearAll, setConfirmingClearAll] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({ top: 64, right: 24 });
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true
  );
  const [authBlocked, setAuthBlocked] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState<NotificationItem | null>(null);
  const [toastNotification, setToastNotification] = useState<NotificationItem | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const seenUnreadIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const errorToastTimerRef = useRef<number | null>(null);

  const queryKey = ['notifications', user?.id || user?._id || 'me'] as const;
  const isEnabled = Boolean(user && token && !authBlocked);

  const showErrorToast = (msg: string) => {
    setErrorToast(msg);
    if (errorToastTimerRef.current) {
      window.clearTimeout(errorToastTimerRef.current);
    }
    errorToastTimerRef.current = window.setTimeout(() => {
      setErrorToast(null);
    }, 4500);
  };

  // Reset auth-blocked flag and seen state when token changes (e.g. fresh login or logout)
  useEffect(() => {
    setAuthBlocked(false);
    seenUnreadIdsRef.current = new Set();
    hasInitializedRef.current = false;
    setToastNotification(null);
    setConfirmingClearAll(false);
    if (!token || !user) {
      setIsOpen(false);
      setSelectedNotification(null);
      queryClient.removeQueries({ queryKey: ['notifications'] });
    }
  }, [token, user, queryClient]);

  // Track tab visibility and refresh immediately when tab becomes visible again
  useEffect(() => {
    const handleVisibilityChange = () => {
      const visible = document.visibilityState === 'visible';
      setIsTabVisible(visible);
      if (visible && isEnabled) {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isEnabled, queryClient]);

  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => fetchNotifications({ limit: 30 }),
    enabled: isEnabled,
    refetchInterval: isEnabled && isTabVisible ? 20_000 : false,
    refetchIntervalInBackground: false,
    retry: (failureCount, err: any) => {
      if (err?.status === 401) return false;
      return failureCount < 1;
    },
  });

  // Stop polling on 401
  useEffect(() => {
    const errStatus = (error as (Error & { status?: number }) | null)?.status;
    if (errStatus === 401) {
      setAuthBlocked(true);
    }
  }, [error]);

  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  // Detect newly arrived unread notifications for toast + optional browser Notification
  useEffect(() => {
    if (!isEnabled || !data) return;
    const unreadItems = data.notifications.filter((n) => !n.readAt);

    if (!hasInitializedRef.current) {
      seenUnreadIdsRef.current = new Set(unreadItems.map((n) => n.id));
      hasInitializedRef.current = true;
      return;
    }

    const newlyArrived = unreadItems.filter((n) => !seenUnreadIdsRef.current.has(n.id));
    for (const item of unreadItems) {
      seenUnreadIdsRef.current.add(item.id);
    }

    if (newlyArrived.length > 0) {
      const latest = newlyArrived[0];
      setToastNotification(latest);
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToastNotification(null);
      }, 6000);

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`${latest.employeeName} — Extended Idle`, {
            body: `Idle for ${latest.idleMinutes} minute${latest.idleMinutes === 1 ? '' : 's'} (${formatIstDateTime(latest.createdAt)})`,
          });
        } catch {
          // Ignore browser notification errors in restricted contexts
        }
      }
    }
  }, [data, isEnabled]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (errorToastTimerRef.current) window.clearTimeout(errorToastTimerRef.current);
    };
  }, []);

  const markReadMutation = useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<NotificationsResponse>(queryKey);
      if (prev) {
        const target = prev.notifications.find((n) => n.id === id);
        const wasUnread = Boolean(target && !target.readAt);
        queryClient.setQueryData<NotificationsResponse>(queryKey, {
          notifications: prev.notifications.map((n) =>
            n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n
          ),
          unreadCount: wasUnread ? Math.max(0, prev.unreadCount - 1) : prev.unreadCount,
        });
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<NotificationsResponse>(queryKey);
      if (prev) {
        const nowIso = new Date().toISOString();
        queryClient.setQueryData<NotificationsResponse>(queryKey, {
          notifications: prev.notifications.map((n) => ({ ...n, readAt: n.readAt || nowIso })),
          unreadCount: 0,
        });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
      showErrorToast('Failed to mark all notifications as read.');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const dismissMutation = useMutation({
    mutationFn: (id: string) => dismissNotification(id),
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<NotificationsResponse>(queryKey);
      if (prev) {
        const target = prev.notifications.find((n) => n.id === id);
        const wasUnread = Boolean(target && !target.readAt);
        queryClient.setQueryData<NotificationsResponse>(queryKey, {
          notifications: prev.notifications.filter((n) => n.id !== id),
          unreadCount: wasUnread ? Math.max(0, prev.unreadCount - 1) : prev.unreadCount,
        });
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
      showErrorToast('Could not dismiss notification. Please try again.');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const clearAllMutation = useMutation({
    mutationFn: () => clearAllNotifications(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<NotificationsResponse>(queryKey);
      queryClient.setQueryData<NotificationsResponse>(queryKey, {
        notifications: [],
        unreadCount: 0,
      });
      setConfirmingClearAll(false);
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
      showErrorToast('Could not clear notifications. Please try again.');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const updateMenuPosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setMenuPos({
      top: rect.bottom + 8,
      right: Math.max(12, window.innerWidth - rect.right),
    });
  };

  useEffect(() => {
    setIsOpen(false);
    setConfirmingClearAll(false);
  }, [currentPath]);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setIsOpen(false);
        setConfirmingClearAll(false);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setConfirmingClearAll(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', updateMenuPosition);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  if (!user || !token) return null;

  const badgeText = unreadCount > 9 ? '9+' : String(unreadCount);

  const handleNotificationClick = (item: NotificationItem) => {
    setIsOpen(false);
    setConfirmingClearAll(false);
    setSelectedNotification(item);
    if (!item.readAt) {
      markReadMutation.mutate(item.id);
    }
  };

  const handleEnableDesktopAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setDesktopPermission(result);
    } catch {
      // Ignore permission request errors
    }
  };

  const supportsDesktopAlerts = typeof window !== 'undefined' && 'Notification' in window;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => {
          setIsOpen((prev) => !prev);
          setConfirmingClearAll(false);
        }}
        className="relative p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/60 focus:outline-none focus:ring-2 focus:ring-brand-500/60 transition cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-md border border-[#0d1424]">
            {badgeText}
          </span>
        )}
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Notifications"
            style={{ top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            className="fixed z-40 w-80 sm:w-96 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden origin-top-right"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-white">Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-brand-500/20 text-brand-300 border border-brand-500/30 shrink-0">
                    {unreadCount} unread
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  disabled={unreadCount === 0 || markAllMutation.isPending}
                  onClick={() => markAllMutation.mutate()}
                  aria-label="Mark all notifications as read"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-400 hover:text-brand-300 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark all as read</span>
                </button>

                <button
                  type="button"
                  disabled={notifications.length === 0 || clearAllMutation.isPending}
                  onClick={() => setConfirmingClearAll(true)}
                  aria-label="Clear all notifications"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-rose-300 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear all</span>
                </button>
              </div>
            </div>

            {/* Inline Clear-All Confirmation */}
            {confirmingClearAll && (
              <div className="px-4 py-2.5 bg-rose-500/10 border-b border-rose-500/25 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-rose-200">
                  Clear all notifications?
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmingClearAll(false)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-300 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={clearAllMutation.isPending}
                    onClick={() => clearAllMutation.mutate()}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-[11px] font-semibold text-white transition disabled:opacity-50 cursor-pointer"
                  >
                    Yes
                  </button>
                </div>
              </div>
            )}

            {/* Optional Desktop Alerts Opt-in (explicit user click only) */}
            {supportsDesktopAlerts && desktopPermission === 'default' && (
              <div className="px-4 py-2 bg-slate-950/40 border-b border-slate-800/80 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">Desktop alerts are off</span>
                <button
                  type="button"
                  onClick={handleEnableDesktopAlerts}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-500/15 hover:bg-brand-500/25 text-brand-300 border border-brand-500/30 text-[11px] font-semibold transition cursor-pointer"
                >
                  <BellRing className="w-3 h-3" />
                  <span>Enable desktop alerts</span>
                </button>
              </div>
            )}

            {/* List */}
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-800/60">
              {isLoading ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Loading notifications...
                </div>
              ) : notifications.length === 0 ? (
                <div className="py-10 px-4 text-center">
                  <Bell className="w-6 h-6 text-slate-600 mx-auto mb-2" />
                  <p className="text-xs font-medium text-slate-300">You&apos;re all caught up</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Extended idle alerts will appear here when triggered.
                  </p>
                </div>
              ) : (
                notifications.map((item) => {
                  const isUnread = !item.readAt;
                  return (
                    <div
                      key={item.id}
                      role="menuitem"
                      tabIndex={0}
                      onClick={() => handleNotificationClick(item)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleNotificationClick(item);
                        }
                      }}
                      className={`w-full text-left px-4 py-3 transition flex items-start gap-3 cursor-pointer focus:outline-none focus:bg-slate-800/70 ${
                        isUnread
                          ? 'bg-brand-500/10 hover:bg-brand-500/15'
                          : 'hover:bg-slate-800/60'
                      }`}
                    >
                      <span
                        className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                          isUnread ? 'bg-brand-400' : 'bg-slate-700'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-100 truncate">
                          {item.employeeName}
                        </p>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                          idle for {item.idleMinutes} minute{item.idleMinutes === 1 ? '' : 's'}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3 text-slate-500" />
                          {formatIstDateTime(item.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        title="Dismiss"
                        aria-label={`Dismiss notification for ${item.employeeName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          dismissMutation.mutate(item.id);
                        }}
                        className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/60 transition shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Error Toast */}
      {errorToast &&
        createPortal(
          <div className="fixed bottom-5 right-5 z-50 max-w-sm w-full bg-rose-950/95 border border-rose-500/40 rounded-2xl shadow-2xl p-3.5 flex items-center gap-3">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <p className="text-xs text-rose-100 flex-1">{errorToast}</p>
            <button
              type="button"
              aria-label="Close error message"
              onClick={() => setErrorToast(null)}
              className="p-1 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>,
          document.body
        )}

      {/* New Unread Notification Toast */}
      {toastNotification &&
        createPortal(
          <div className="fixed bottom-5 right-5 z-50 max-w-sm w-full bg-slate-900 border border-brand-500/40 rounded-2xl shadow-2xl p-4 flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-brand-500/15 border border-brand-500/30 flex items-center justify-center text-brand-400 shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <button
              type="button"
              onClick={() => {
                const target = toastNotification;
                setToastNotification(null);
                handleNotificationClick(target);
              }}
              className="min-w-0 flex-1 text-left cursor-pointer"
            >
              <p className="text-xs font-bold text-white truncate">
                {toastNotification.employeeName}
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                idle for {toastNotification.idleMinutes} minute{toastNotification.idleMinutes === 1 ? '' : 's'}
              </p>
              <p className="text-[10px] text-slate-400 mt-1 font-mono">
                {formatIstDateTime(toastNotification.createdAt)}
              </p>
            </button>
            <button
              type="button"
              aria-label="Dismiss notification toast"
              onClick={() => setToastNotification(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>,
          document.body
        )}

      {/* Shared DataViewModal for Notification Details */}
      <DataViewModal
        isOpen={Boolean(selectedNotification)}
        onClose={() => setSelectedNotification(null)}
        title="Extended Idle Alert"
        subtitle={selectedNotification ? selectedNotification.employeeName : undefined}
        sections={
          selectedNotification
            ? [
                {
                  title: 'Alert Details',
                  fields: [
                    { label: 'Employee', value: selectedNotification.employeeName },
                    {
                      label: 'Idle Duration',
                      value: `idle for ${selectedNotification.idleMinutes} minute${
                        selectedNotification.idleMinutes === 1 ? '' : 's'
                      }`,
                    },
                    { label: 'Time (IST)', value: formatIstDateTime(selectedNotification.createdAt) },
                    {
                      label: 'Status',
                      value: selectedNotification.readAt ? 'Read' : 'Unread',
                    },
                    ...(selectedNotification.message
                      ? [{ label: 'Summary', value: selectedNotification.message }]
                      : []),
                  ],
                },
              ]
            : []
        }
      />
    </>
  );
};
