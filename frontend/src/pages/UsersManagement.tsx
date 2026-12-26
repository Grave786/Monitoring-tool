import React, { useMemo, useState } from 'react';
import { Dropdown } from '../components/common/Dropdown';
import { InfiniteScrollFooter } from '../components/common/InfiniteScrollFooter';
import {
  DataViewModal,
  isInteractiveRowClick,
  handleRowKeyDown,
  formatIstDateTime,
} from '../components/common/DataViewModal';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchUsersDirectory,
  createTenantUser,
  updateTenantUser,
  resetTenantUserPassword,
  fetchRoles,
  User,
  CustomRole,
} from '../services/api';

import { useAuth } from '../context/AuthContext';

import {
  Users,
  UserPlus,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Search,
  Filter,
  CheckCircle,
  Ban,
  KeyRound,
  Copy,
  Check,
  X,
  AlertCircle,
} from 'lucide-react';

export const UsersManagement: React.FC = () => {
  const { user: currentUser } = useAuth();
  const perms = currentUser?.permissions || [];
  const canCreateUser = perms.includes('users.create');
  const canUpdateUser = perms.includes('users.update');
  const canDeleteUser = perms.includes('users.delete');
  const canResetUserPassword = currentUser?.role === 'admin' && perms.includes('users.reset_password');
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tempPasswordModal, setTempPasswordModal] = useState<{
    name: string;
    email: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedTemp, setCopiedTemp] = useState(false);
  const [viewingUser, setViewingUser] = useState<User | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<'reset' | 'status' | null>(null);

  // User form state (Add / Edit)
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<string>('employee');
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('');

  const {
    data: usersPages,
    isLoading,
    isError,
    error: usersError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ['users', roleFilter, statusFilter, search],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchUsersDirectory({
        role: roleFilter || undefined,
        status: statusFilter || undefined,
        search: search || undefined,
        page: pageParam,
        limit: 10,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasMore ? lastPage.meta.page + 1 : undefined,
  });

  const users = useMemo(() => {
    const seen = new Set<string>();
    const merged: User[] = [];
    for (const p of usersPages?.pages || []) {
      for (const u of p.items) {
        const key = String(u._id || u.id || '');
        if (key && !seen.has(key)) {
          seen.add(key);
          merged.push(u);
        }
      }
    }
    return merged;
  }, [usersPages]);

  const totalMembers = usersPages?.pages[0]?.meta.total ?? users.length;

  const { data: customRoles = [] } = useQuery<CustomRole[]>({
    queryKey: ['roles'],
    queryFn: fetchRoles,
  });

  const resetUserForm = () => {
    setEditingUser(null);
    setName('');
    setEmail('');
    setPassword('');
    setRole('employee');
    setDepartment('');
    setDesignation('');
    setError(null);
  };

  const openAddUserModal = () => {
    resetUserForm();
    setIsModalOpen(true);
  };

  const openEditUserModal = (u: User) => {
    setEditingUser(u);
    setName(u.name);
    setEmail(u.email);
    setPassword('');
    setRole(u.role);
    setDepartment(u.department || '');
    setDesignation(u.designation || '');
    setError(null);
    setIsModalOpen(true);
  };

  const createMutation = useMutation({
    mutationFn: createTenantUser,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setIsModalOpen(false);
      resetUserForm();
      if (created?.temporaryPassword) {
        setCopiedTemp(false);
        setTempPasswordModal({
          name: created.name,
          email: created.email,
          temporaryPassword: created.temporaryPassword,
        });
      }
    },
    onError: (err: any) => {
      setError(err.message || 'Failed to create user');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ userId, payload }: { userId: string; payload: any }) =>
      updateTenantUser(userId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setIsModalOpen(false);
      resetUserForm();
    },
    onError: (err: any) => {
      setError(err.message || 'Failed to update user');
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: 'active' | 'inactive' }) =>
      updateTenantUser(userId, { status }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setPendingConfirm(null);
      if (updated) {
        setViewingUser(updated);
      }
    },
    onError: (err: any) => {
      setPendingConfirm(null);
      window.alert(err.message || 'Failed to update user status');
    },
  });

  const resetPasswordMutation = useMutation({
    mutationFn: ({ userId }: { userId: string; name: string; email: string }) =>
      resetTenantUserPassword(userId),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setPendingConfirm(null);
      setViewingUser(null);
      setCopiedTemp(false);
      setTempPasswordModal({
        name: variables.name,
        email: variables.email,
        temporaryPassword: data.temporaryPassword,
      });
    },
    onError: (err: any) => {
      setPendingConfirm(null);
      window.alert(err.message || 'Failed to reset password');
    },
  });

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (editingUser) {
      const targetId = editingUser._id || editingUser.id;
      if (!targetId) {
        setError('Missing user ID');
        return;
      }
      updateMutation.mutate({
        userId: targetId,
        payload: {
          name,
          role,
          department: department || undefined,
          designation: designation || undefined,
        },
      });
    } else {
      createMutation.mutate({
        name,
        email,
        ...(password.trim() ? { password: password.trim() } : {}),
        role,
        department: department || undefined,
        designation: designation || undefined,
      });
    }
  };

  const getPolicyBadge = (userRole?: string) => {
    const normalizedRole = String(userRole ?? '').trim().toLowerCase();
    const customMatch = customRoles.find(
      (r) => String(r?.normalizedName || r?.name || '').trim().toLowerCase() === normalizedRole
    );
    const isLevel1 = customMatch
      ? customMatch.monitoringLevel === 'level_1'
      : ['hr', 'manager', 'bda', 'admin'].includes(normalizedRole);

    if (isLevel1) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
          <ShieldCheck className="w-3 h-3" />
          Level 1 (No Screen Captures)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/30">
        <ShieldAlert className="w-3 h-3" />
        Level 2 (Full Monitoring)
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-400" />
            User & Employee Directory
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage organization members, role-based access, and dynamic monitoring policies.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canCreateUser && (
            <button
              onClick={openAddUserModal}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg gradient-brand text-xs font-semibold text-white shadow-lg shadow-brand-500/20 hover:opacity-95 transition"
            >
              <UserPlus className="w-4 h-4" />
              Add Member
            </button>
          )}
        </div>
      </div>

      {/* Filters bar */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-center justify-between backdrop-blur-sm">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by name, email, or employee ID..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-400 focus:outline-none focus:border-brand-500 transition"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap"> 
          <Dropdown
            size="sm"
            ariaLabel="Filter by role"
            leftIcon={<Filter className="w-3.5 h-3.5 text-slate-400" />}
            value={roleFilter}
            onChange={(val) => {
              setRoleFilter(val);
            }}
            minMenuWidth={170}
            options={[
              { value: '', label: 'All Roles' },
              { value: 'admin', label: 'Admin' },
              { value: 'hr', label: 'HR' },
              { value: 'manager', label: 'Manager' },
              { value: 'bda', label: 'BDA' },
              { value: 'employee', label: 'Employee' },
              ...customRoles.map((cr) => ({ value: cr.name, label: cr.name })),
            ]}
          />
          <Dropdown
            size="sm"
            ariaLabel="Filter by status"
            leftIcon={<Filter className="w-3.5 h-3.5 text-slate-400" />}
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val);
            }}
            minMenuWidth={150}
            options={[
              { value: '', label: 'All Statuses' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
              { value: 'suspended', label: 'Suspended' },
            ]}
          />
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden backdrop-blur-sm shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/70 border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-6 py-3.5">Employee</th>
                <th className="px-6 py-3.5">Employee ID</th>
                <th className="px-6 py-3.5">Role</th>
                <th className="px-6 py-3.5">Department</th>
                <th className="px-6 py-3.5">Assigned Policy</th>
                <th className="px-6 py-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-400">
                    Loading tenant directory...
                  </td>
                </tr>
              ) : isError ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-red-400">
                    {(usersError as Error)?.message || 'Failed to load users.'}
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-400">
                    No users matching criteria.
                  </td>
                </tr>
              ) : (
                users.map((u: User) => {
                  const targetId = u._id || u.id || '';
                  const isActiveMember = u.isActive ?? (String(u.status || '').toLowerCase() === 'active');
                  return (
                  <tr
                    key={targetId}
                    tabIndex={0}
                    onClick={(e) => {
                      if (!isInteractiveRowClick(e)) {
                        setPendingConfirm(null);
                        setViewingUser(u);
                      }
                    }}
                    onKeyDown={(e) =>
                      handleRowKeyDown(e, () => {
                        setPendingConfirm(null);
                        setViewingUser(u);
                      })
                    }
                    className="hover:bg-slate-800/30 transition cursor-pointer focus:outline-none focus:bg-slate-800/40"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-brand-300">
                          {(u.name || 'U').substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-slate-100">{u.name}</p>
                            {u.source === 'legacy' && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                                Legacy
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-[11px] text-slate-300">
                      {u.emp_id || '—'}
                    </td>
                    <td className="px-6 py-4">
                      <span className="capitalize font-medium text-slate-300">{u.role}</span>
                    </td>
                    <td className="px-6 py-4 text-slate-400">
                      {u.department || '—'} {u.designation ? `• ${u.designation}` : ''}
                    </td>
                    <td className="px-6 py-4">
                      {getPolicyBadge(u.role)}
                    </td>
                    <td className="px-6 py-4">
                      {isActiveMember ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          <CheckCircle className="w-2.5 h-2.5" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-red-500/10 text-red-400 border border-red-500/20 capitalize">
                          <Ban className="w-2.5 h-2.5" />
                          {u.status || 'Inactive'}
                        </span>
                      )}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <InfiniteScrollFooter
          loadedCount={users.length}
          totalCount={totalMembers}
          hasNextPage={Boolean(hasNextPage)}
          isFetchingNextPage={isFetchingNextPage}
          onLoadMore={() => fetchNextPage()}
          itemLabel="members"
        />
      </div>

      {/* ADD / EDIT USER MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative">
            <button
              onClick={() => {
                setIsModalOpen(false);
                resetUserForm();
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-brand-400" />
              {editingUser ? 'Edit Organisation Member' : 'Add Organisation Member'}
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              {editingUser
                ? 'Update member details, assigned role, and monitoring policy.'
                : 'Create an account and assign a role and workforce monitoring policy.'}
            </p>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSaveUser} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="Jane Smith"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500"
                />
              </div>

              {!editingUser && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                    <input
                      type="email"
                      required
                      placeholder="jane.smith@acme.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Temporary Password <span className="text-slate-500">(leave blank to auto-generate)</span>
                    </label>
                    <input
                      type="password"
                      placeholder="Leave blank to generate one-time password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Role</label>
                  <Dropdown
                    size="sm"
                    ariaLabel="Select user role"
                    value={role}
                    onChange={setRole}
                    className="w-full"
                    options={[
                      { value: 'employee', label: 'Employee (Level 2)' },
                      { value: 'hr', label: 'HR (Level 1)' },
                      { value: 'manager', label: 'Manager (Level 1)' },
                      { value: 'bda', label: 'BDA (Level 1)' },
                      { value: 'admin', label: 'Admin (Level 1)' },
                      ...customRoles.map((cr) => ({
                        value: cr.name,
                        label: `${cr.name} (${cr.monitoringLevel === 'level_1' ? 'Level 1' : 'Level 2'})`,
                      })),
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Department</label>
                  <input
                    type="text"
                    placeholder="Engineering"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Job Designation</label>
                <input
                  type="text"
                  placeholder="Software Engineer"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    resetUserForm();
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
                  {editingUser
                    ? updateMutation.isPending
                      ? 'Saving...'
                      : 'Save Changes'
                    : createMutation.isPending
                      ? 'Creating...'
                      : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ONE-TIME TEMPORARY PASSWORD MODAL */}
      {tempPasswordModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative">
            <button
              onClick={() => setTempPasswordModal(null)}
              className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-400" />
              Temporary Password Generated
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Share this one-time password with <span className="text-slate-200 font-medium">{tempPasswordModal.name}</span> ({tempPasswordModal.email}). They will be required to change it on next login, and it will not be shown again.
            </p>
            <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-950 border border-slate-800 mb-4">
              <code className="text-sm font-mono text-amber-300 select-all break-all">
                {tempPasswordModal.temporaryPassword}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(tempPasswordModal.temporaryPassword);
                  setCopiedTemp(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 shrink-0"
              >
                {copiedTemp ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedTemp ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setTempPasswordModal(null)}
                className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <DataViewModal
        isOpen={Boolean(viewingUser)}
        onClose={() => {
          setPendingConfirm(null);
          setViewingUser(null);
        }}
        title={viewingUser?.name || 'Member Details'}
        subtitle={viewingUser?.email}
        sections={
          viewingUser
            ? [
                {
                  title: 'Account & Identity',
                  fields: [
                    { label: 'Full Name', value: viewingUser.name },
                    { label: 'Email', value: viewingUser.email },
                    { label: 'Employee ID', value: viewingUser.emp_id || '—' },
                    { label: 'Role', value: <span className="capitalize">{viewingUser.role}</span> },
                    { label: 'Department', value: viewingUser.department || '—' },
                    { label: 'Designation', value: viewingUser.designation || '—' },
                    { label: 'Status', value: <span className="capitalize">{viewingUser.status || 'Active'}</span> },
                    { label: 'Source', value: viewingUser.source === 'legacy' ? 'Legacy Employee' : 'Modern User' },
                    { label: 'Last Login', value: formatIstDateTime(viewingUser.lastLoginAt) },
                    { label: 'Created At', value: formatIstDateTime(viewingUser.createdAt) },
                  ],
                },
              ]
            : []
        }
        actions={
          viewingUser
            ? (() => {
                const targetId = viewingUser._id || viewingUser.id || '';
                const isSelf = targetId === (currentUser?.id || currentUser?._id);
                const isActiveMember =
                  viewingUser.isActive ?? String(viewingUser.status || '').toLowerCase() === 'active';

                if (pendingConfirm === 'reset') {
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-amber-300">Generate temporary password?</span>
                      <button
                        type="button"
                        disabled={resetPasswordMutation.isPending}
                        onClick={() =>
                          resetPasswordMutation.mutate({
                            userId: targetId,
                            name: viewingUser.name,
                            email: viewingUser.email,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/30 hover:bg-amber-500/30 text-xs font-semibold transition disabled:opacity-50"
                      >
                        {resetPasswordMutation.isPending ? 'Resetting...' : 'Confirm Reset'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingConfirm(null)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  );
                }

                if (pendingConfirm === 'status') {
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-200">
                        {isActiveMember ? 'Deactivate this user?' : 'Activate this user?'}
                      </span>
                      <button
                        type="button"
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({
                            userId: targetId,
                            status: isActiveMember ? 'inactive' : 'active',
                          })
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition disabled:opacity-50 ${
                          isActiveMember
                            ? 'bg-red-500/20 text-red-200 border border-red-500/30 hover:bg-red-500/30'
                            : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/30 hover:bg-emerald-500/30'
                        }`}
                      >
                        {statusMutation.isPending
                          ? 'Updating...'
                          : isActiveMember
                            ? 'Confirm Deactivate'
                            : 'Confirm Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingConfirm(null)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  );
                }

                return (
                  <>
                    {canUpdateUser && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = viewingUser;
                          setPendingConfirm(null);
                          setViewingUser(null);
                          openEditUserModal(target);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 text-xs font-medium transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    )}
                    {canResetUserPassword && viewingUser.authSource !== 'hrms' && (
                      <button
                        type="button"
                        onClick={() => setPendingConfirm('reset')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-amber-300 hover:bg-slate-700 text-xs font-medium transition"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Reset Password
                      </button>
                    )}
                    {canResetUserPassword && viewingUser.authSource === 'hrms' && (
                      <span className="text-xs text-slate-400 px-2">
                        Password is managed in HRMS
                      </span>
                    )}
                    {!isSelf && canDeleteUser && (
                      <button
                        type="button"
                        onClick={() => setPendingConfirm('status')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                          isActiveMember
                            ? 'bg-red-500/10 text-red-300 hover:bg-red-500/20 border border-red-500/20'
                            : 'bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/20'
                        }`}
                      >
                        {isActiveMember ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </>
                );
              })()
            : undefined
        }
      />
    </div>
  );
};
