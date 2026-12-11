import React, { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  ShieldPlus,
  Search,
  Filter,
  Pencil,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  fetchRolesDirectory,
  createCustomRole,
  updateCustomRole,
  deleteCustomRole,
  CustomRole,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Dropdown } from '../components/common/Dropdown';
import { InfiniteScrollFooter } from '../components/common/InfiniteScrollFooter';
import {
  DataViewModal,
  isInteractiveRowClick,
  handleRowKeyDown,
  formatIstDateTime,
} from '../components/common/DataViewModal';

const BUILT_IN_ROLE_NAMES = ['super_admin', 'admin', 'manager', 'hr', 'bda', 'employee'];

interface PermissionGroup {
  module: string;
  permissions: { key: string; action: string }[];
}

const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    module: 'Dashboard',
    permissions: [{ key: 'dashboard.view', action: 'View' }],
  },
  {
    module: 'Users',
    permissions: [
      { key: 'users.view', action: 'View' },
      { key: 'users.create', action: 'Create' },
      { key: 'users.update', action: 'Update' },
      { key: 'users.delete', action: 'Delete / Deactivate' },
      { key: 'users.reset_password', action: 'Reset Password' },
    ],
  },
  {
    module: 'Roles',
    permissions: [
      { key: 'roles.view', action: 'View' },
      { key: 'roles.create', action: 'Create' },
      { key: 'roles.update', action: 'Update' },
      { key: 'roles.delete', action: 'Delete' },
      { key: 'roles.assign_permissions', action: 'Assign Permissions' },
    ],
  },
  {
    module: 'Attendance',
    permissions: [
      { key: 'attendance.view', action: 'View Own' },
      { key: 'attendance.view_all', action: 'View All Employees' },
      { key: 'attendance.export', action: 'Export' },
    ],
  },
  {
    module: 'App Activity',
    permissions: [{ key: 'activity.view', action: 'View' }],
  },
  {
    module: 'Web & Browsers',
    permissions: [{ key: 'browser.view', action: 'View' }],
  },
  {
    module: 'Screenshots',
    permissions: [
      { key: 'screenshots.view', action: 'View' },
      { key: 'screenshots.delete', action: 'Delete' },
    ],
  },
  {
    module: 'Computers & Agents',
    permissions: [
      { key: 'devices.view', action: 'View' },
      { key: 'devices.update', action: 'Update Policy' },
    ],
  },
  {
    module: 'System Events',
    permissions: [{ key: 'system_events.view', action: 'View' }],
  },
  {
    module: 'Workforce Reports',
    permissions: [
      { key: 'reports.view', action: 'View' },
      { key: 'reports.export', action: 'Export' },
    ],
  },
  {
    module: 'Audit Logs',
    permissions: [{ key: 'audit_logs.view', action: 'View' }],
  },
  {
    module: 'Organisation Settings',
    permissions: [
      { key: 'settings.view', action: 'View' },
      { key: 'settings.update', action: 'Update' },
    ],
  },
];

export const RolesPage: React.FC = () => {
  const { user: currentUser, organisation } = useAuth();
  const queryClient = useQueryClient();
  const userPerms = currentUser?.permissions || [];
  const canCreateRole = userPerms.includes('roles.create');
  const canUpdateRole = userPerms.includes('roles.update');
  const canDeleteRole = userPerms.includes('roles.delete');
  const canAssignPerms = userPerms.includes('roles.assign_permissions');
  const showActionsColumn = canUpdateRole || canDeleteRole;

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<CustomRole | null>(null);
  const [roleName, setRoleName] = useState('');
  const [monitoringLevel, setMonitoringLevel] = useState<'level_1' | 'level_2'>('level_2');
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([
    'dashboard.view',
    'attendance.view',
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRole, setViewingRole] = useState<CustomRole | null>(null);

  const {
    data,
    isLoading,
    isError,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ['roles-directory', search, levelFilter],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchRolesDirectory({
        search: search || undefined,
        monitoringLevel: levelFilter || undefined,
        page: pageParam,
        limit: 10,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasMore ? lastPage.meta.page + 1 : undefined,
  });

  const roles = useMemo(() => {
    const seen = new Set<string>();
    const merged: CustomRole[] = [];
    for (const page of data?.pages || []) {
      for (const r of page.items) {
        if (!seen.has(r._id)) {
          seen.add(r._id);
          merged.push(r);
        }
      }
    }
    return merged;
  }, [data]);

  const totalCount = data?.pages[0]?.meta.total ?? roles.length;

  const resetForm = () => {
    setEditingRole(null);
    setRoleName('');
    setMonitoringLevel('level_2');
    setSelectedPermissions(['dashboard.view', 'attendance.view']);
    setFormError(null);
  };

  const openCreateModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (r: CustomRole) => {
    setEditingRole(r);
    setRoleName(r.name || r.role_name || '');
    setMonitoringLevel(r.monitoringLevel || 'level_2');
    setSelectedPermissions(
      r.permissions && r.permissions.length > 0
        ? r.permissions
        : ['dashboard.view', 'attendance.view']
    );
    setFormError(null);
    setIsModalOpen(true);
  };

  const createMutation = useMutation({
    mutationFn: createCustomRole,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles-directory'] });
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setIsModalOpen(false);
      resetForm();
    },
    onError: (err: any) => setFormError(err.message || 'Failed to create role'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ roleId, payload }: { roleId: string; payload: any }) =>
      updateCustomRole(roleId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles-directory'] });
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setIsModalOpen(false);
      resetForm();
    },
    onError: (err: any) => setFormError(err.message || 'Failed to update role'),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteCustomRole,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles-directory'] });
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err: any) => window.alert(err.message || 'Failed to delete role'),
  });

  const togglePermission = (perm: string) => {
    if (!canAssignPerms) return;
    setSelectedPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const toggleModule = (group: PermissionGroup) => {
    if (!canAssignPerms) return;
    const keys = group.permissions.map((p) => p.key);
    const allSelected = keys.every((k) => selectedPermissions.includes(k));
    if (allSelected) {
      setSelectedPermissions((prev) => prev.filter((p) => !keys.includes(p)));
    } else {
      setSelectedPermissions((prev) => Array.from(new Set([...prev, ...keys])));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = roleName.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      setFormError('Role name must be between 2 and 50 characters.');
      return;
    }
    if (BUILT_IN_ROLE_NAMES.includes(trimmed.toLowerCase())) {
      setFormError(`'${trimmed}' is a built-in role. Choose a different name.`);
      return;
    }

    if (editingRole) {
      updateMutation.mutate({
        roleId: editingRole._id,
        payload: {
          name: trimmed,
          monitoringLevel,
          ...(canAssignPerms ? { permissions: selectedPermissions } : {}),
        },
      });
    } else {
      createMutation.mutate({
        name: trimmed,
        monitoringLevel,
        ...(canAssignPerms ? { permissions: selectedPermissions } : {}),
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-brand-400" />
            Roles & RBAC
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage organisation-scoped custom roles, module permissions, and monitoring policies
            {organisation?.name ? ` for ${organisation.name}` : ''}.
          </p>
        </div>

        {canCreateRole && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg gradient-brand text-xs font-semibold text-white shadow-lg shadow-brand-500/20 hover:opacity-95 transition self-start sm:self-auto"
          >
            <ShieldPlus className="w-4 h-4" />
            Create Role
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-center justify-between backdrop-blur-sm">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search roles by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-400 focus:outline-none focus:border-brand-500 transition"
          />
        </div>

        <Dropdown
          size="sm"
          ariaLabel="Filter by monitoring level"
          leftIcon={<Filter className="w-3.5 h-3.5 text-slate-400" />}
          value={levelFilter}
          onChange={setLevelFilter}
          minMenuWidth={180}
          options={[
            { value: '', label: 'All Monitoring Levels' },
            { value: 'level_1', label: 'Level 1 (No Screenshots)' },
            { value: 'level_2', label: 'Level 2 (Full Monitoring)' },
          ]}
        />
      </div>

      {/* Roles Table */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden backdrop-blur-sm shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/70 border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-6 py-3.5">Role Name</th>
                <th className="px-6 py-3.5">Organisation</th>
                <th className="px-6 py-3.5">Monitoring Policy</th>
                <th className="px-6 py-3.5">Permissions</th>
                {showActionsColumn && <th className="px-6 py-3.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {isLoading ? (
                <tr>
                  <td colSpan={showActionsColumn ? 5 : 4} className="px-6 py-12 text-center text-slate-400">
                    Loading roles...
                  </td>
                </tr>
              ) : isError ? (
                <tr>
                  <td colSpan={showActionsColumn ? 5 : 4} className="px-6 py-12 text-center text-red-400">
                    {(error as Error)?.message || 'Failed to load roles.'}
                  </td>
                </tr>
              ) : roles.length === 0 ? (
                <tr>
                  <td colSpan={showActionsColumn ? 5 : 4} className="px-6 py-12 text-center text-slate-400">
                    No custom roles found for this organisation.
                  </td>
                </tr>
              ) : (
                roles.map((r) => {
                  const displayName = r.name || r.role_name || 'Unnamed Role';
                  const perms = r.permissions || [];
                  return (
                    <tr
                      key={r._id}
                      tabIndex={0}
                      onClick={(e) => {
                        if (!isInteractiveRowClick(e)) setViewingRole(r);
                      }}
                      onKeyDown={(e) => handleRowKeyDown(e, () => setViewingRole(r))}
                      className="hover:bg-slate-800/30 transition cursor-pointer focus:outline-none focus:bg-slate-800/40"
                    >
                      <td className="px-6 py-4">
                        <p className="font-semibold text-slate-100">{displayName}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{r.normalizedName}</p>
                      </td>
                      <td className="px-6 py-4 text-slate-400">
                        {organisation?.name || 'Current Organisation'}
                      </td>
                      <td className="px-6 py-4">
                        {r.monitoringLevel === 'level_1' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            <ShieldCheck className="w-3 h-3" />
                            Level 1 (No Screen Captures)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/30">
                            <ShieldAlert className="w-3 h-3" />
                            Level 2 (Full Monitoring)
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-1 max-w-md">
                          {perms.length === 0 ? (
                            <span className="text-slate-500">Default employee permissions</span>
                          ) : (
                            perms.slice(0, 4).map((p) => (
                              <span
                                key={p}
                                className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300 font-mono"
                              >
                                {p}
                              </span>
                            ))
                          )}
                          {perms.length > 4 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-800/60 text-[10px] text-slate-400">
                              +{perms.length - 4} more
                            </span>
                          )}
                        </div>
                      </td>
                      {showActionsColumn && (
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canUpdateRole && (
                              <button
                                onClick={() => openEditModal(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 text-[11px] font-medium transition"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                            )}
                            {canDeleteRole && (
                              <button
                                onClick={() => {
                                  if (window.confirm(`Delete role '${displayName}'?`)) {
                                    deleteMutation.mutate(r._id);
                                  }
                                }}
                                disabled={deleteMutation.isPending}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-500/10 text-red-300 hover:bg-red-500/20 border border-red-500/20 text-[11px] font-medium transition disabled:opacity-50"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <InfiniteScrollFooter
          loadedCount={roles.length}
          totalCount={totalCount}
          hasNextPage={Boolean(hasNextPage)}
          isFetchingNextPage={isFetchingNextPage}
          onLoadMore={() => fetchNextPage()}
          itemLabel="roles"
        />
      </div>

      {/* CREATE / EDIT ROLE MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => {
                setIsModalOpen(false);
                resetForm();
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <ShieldPlus className="w-5 h-5 text-brand-400" />
              {editingRole ? 'Edit Custom Role' : 'Create Custom Role'}
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Configure role name, monitoring policy, and module-specific permissions.
            </p>

            {formError && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Role Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. QA Engineer"
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Monitoring Level</label>
                  <Dropdown
                    size="sm"
                    ariaLabel="Select monitoring level"
                    value={monitoringLevel}
                    onChange={(val) => setMonitoringLevel(val as 'level_1' | 'level_2')}
                    className="w-full"
                    options={[
                      { value: 'level_1', label: 'Level 1 — Activity Only (No Screenshots)' },
                      { value: 'level_2', label: 'Level 2 — Full Telemetry & Screenshots' },
                    ]}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Module Permissions
                  </label>
                  <span className="text-[11px] font-semibold text-brand-300">
                    Selected: {selectedPermissions.length} permission{selectedPermissions.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
                  {PERMISSION_GROUPS.map((group) => {
                    const keys = group.permissions.map((p) => p.key);
                    const allChecked = keys.every((k) => selectedPermissions.includes(k));
                    const someChecked = keys.some((k) => selectedPermissions.includes(k));
                    return (
                      <div
                        key={group.module}
                        className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2"
                      >
                        <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-200 cursor-pointer border-b border-slate-800/80 pb-1.5">
                          <span>{group.module}</span>
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-400">
                            <input
                              type="checkbox"
                              disabled={!canAssignPerms}
                              checked={allChecked}
                              ref={(el) => {
                                if (el) el.indeterminate = !allChecked && someChecked;
                              }}
                              onChange={() => toggleModule(group)}
                              className="rounded border-slate-700 bg-slate-900 text-brand-500"
                            />
                            All
                          </span>
                        </label>
                        <div className="space-y-1.5">
                          {group.permissions.map((p) => (
                            <label
                              key={p.key}
                              className="flex items-center justify-between gap-2 text-[11px] text-slate-300 cursor-pointer"
                            >
                              <span>{p.action}</span>
                              <input
                                type="checkbox"
                                disabled={!canAssignPerms}
                                checked={selectedPermissions.includes(p.key)}
                                onChange={() => togglePermission(p.key)}
                                className="rounded border-slate-700 bg-slate-900 text-brand-500"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    resetForm();
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white shadow-md shadow-brand-500/20 hover:opacity-95 transition disabled:opacity-50"
                >
                  {editingRole
                    ? updateMutation.isPending
                      ? 'Saving...'
                      : 'Save Changes'
                    : createMutation.isPending
                      ? 'Creating...'
                      : 'Create Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <DataViewModal
        isOpen={Boolean(viewingRole)}
        onClose={() => setViewingRole(null)}
        title={viewingRole?.name || viewingRole?.role_name || 'Role Details'}
        subtitle={viewingRole?.normalizedName}
        sections={
          viewingRole
            ? [
                {
                  title: 'Role Configuration',
                  fields: [
                    { label: 'Role Name', value: viewingRole.name || viewingRole.role_name || '—' },
                    { label: 'Organisation', value: organisation?.name || 'Current Organisation' },
                    {
                      label: 'Monitoring Level',
                      value: viewingRole.monitoringLevel === 'level_1' ? 'Level 1 (No Screen Captures)' : 'Level 2 (Full Monitoring)',
                    },
                    { label: 'Created At', value: formatIstDateTime(viewingRole.createdAt || viewingRole.created_at) },
                  ],
                },
                {
                  title: 'Assigned Permissions',
                  fields: [
                    {
                      label: `Permissions (${(viewingRole.permissions || []).length})`,
                      value:
                        (viewingRole.permissions || []).length > 0
                          ? (viewingRole.permissions || []).join(', ')
                          : 'Default employee permissions',
                    },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
