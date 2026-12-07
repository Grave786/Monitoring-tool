import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchUsersList,
  createTenantUser,
  updateTenantUser,
  fetchRoles,
  createCustomRole,
  User,
  CustomRole,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  Users,
  UserPlus,
  ShieldPlus,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Search,
  Filter,
  CheckCircle,
  X,
  AlertCircle,
} from 'lucide-react';

const BUILT_IN_ROLE_NAMES = ['admin', 'manager', 'hr', 'bda', 'employee'];

export const UsersManagement: React.FC = () => {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create Role modal state
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleLevel, setNewRoleLevel] = useState<'level_1' | 'level_2'>('level_2');
  const [roleError, setRoleError] = useState<string | null>(null);

  // User form state (Add / Edit)
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<string>('employee');
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('');

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users', roleFilter, search],
    queryFn: () => fetchUsersList({ role: roleFilter || undefined, search: search || undefined }),
  });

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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setIsModalOpen(false);
      resetUserForm();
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

  const createRoleMutation = useMutation({
    mutationFn: createCustomRole,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setIsRoleModalOpen(false);
      setNewRoleName('');
      setNewRoleLevel('level_2');
      setRoleError(null);
    },
    onError: (err: any) => {
      setRoleError(err.message || 'Failed to create role');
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
        password,
        role,
        department: department || undefined,
        designation: designation || undefined,
      });
    }
  };

  const handleCreateRole = (e: React.FormEvent) => {
    e.preventDefault();
    setRoleError(null);
    const trimmed = newRoleName.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      setRoleError('Role name must be between 2 and 50 characters.');
      return;
    }
    if (BUILT_IN_ROLE_NAMES.includes(trimmed.toLowerCase())) {
      setRoleError(`'${trimmed}' is a built-in role. Choose a different name.`);
      return;
    }
    createRoleMutation.mutate({
      name: trimmed,
      monitoringLevel: newRoleLevel,
    });
  };

  const getPolicyBadge = (userRole: string) => {
    const customMatch = customRoles.find(
      (r) => r.normalizedName === userRole.toLowerCase()
    );
    const isLevel1 = customMatch
      ? customMatch.monitoringLevel === 'level_1'
      : ['hr', 'manager', 'bda', 'admin'].includes(userRole);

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
          {currentUser?.role === 'admin' && (
            <button
              onClick={() => {
                setRoleError(null);
                setNewRoleName('');
                setNewRoleLevel('level_2');
                setIsRoleModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <ShieldPlus className="w-4 h-4 text-brand-400" />
              Create Role
            </button>
          )}
          {['admin', 'hr'].includes(currentUser?.role || '') && (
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
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-400 focus:outline-none focus:border-brand-500 transition"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-brand-500 transition"
          >
            <option value="">All Roles</option>
            <option value="admin">Admin</option>
            <option value="hr">HR</option>
            <option value="manager">Manager</option>
            <option value="bda">BDA</option>
            <option value="employee">Employee</option>
            {customRoles.map((cr) => (
              <option key={cr._id} value={cr.name}>
                {cr.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden backdrop-blur-sm shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/70 border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-6 py-3.5">Employee</th>
                <th className="px-6 py-3.5">Role</th>
                <th className="px-6 py-3.5">Department</th>
                <th className="px-6 py-3.5">Assigned Policy</th>
                <th className="px-6 py-3.5">Status</th>
                {['admin', 'hr'].includes(currentUser?.role || '') && (
                  <th className="px-6 py-3.5 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-400">
                    Loading tenant directory...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-400">
                    No users matching criteria.
                  </td>
                </tr>
              ) : (
                users.map((u: User) => (
                  <tr key={u._id || u.id} className="hover:bg-slate-800/30 transition">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-brand-300">
                          {u.name.substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-100">{u.name}</p>
                          <p className="text-[11px] text-slate-400">{u.email}</p>
                        </div>
                      </div>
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
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <CheckCircle className="w-2.5 h-2.5" />
                        Active
                      </span>
                    </td>
                    {['admin', 'hr'].includes(currentUser?.role || '') && (
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => openEditUserModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 text-[11px] font-medium transition"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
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
                    <label className="block text-xs font-medium text-slate-300 mb-1">Initial Password</label>
                    <input
                      type="password"
                      required
                      placeholder="••••••••••••"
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
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                  >
                    <option value="employee">Employee (Level 2)</option>
                    <option value="hr">HR (Level 1)</option>
                    <option value="manager">Manager (Level 1)</option>
                    <option value="bda">BDA (Level 1)</option>
                    <option value="admin">Admin (Level 1)</option>
                    {customRoles.map((cr) => (
                      <option key={cr._id} value={cr.name}>
                        {cr.name} ({cr.monitoringLevel === 'level_1' ? 'Level 1' : 'Level 2'})
                      </option>
                    ))}
                  </select>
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

      {/* CREATE CUSTOM ROLE MODAL (Admin only) */}
      {isRoleModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative">
            <button
              onClick={() => setIsRoleModalOpen(false)}
              className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <ShieldPlus className="w-5 h-5 text-brand-400" />
              Create Custom Role
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Define a custom role with employee-level permissions and a monitoring level.
            </p>

            {roleError && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{roleError}</span>
              </div>
            )}

            <form onSubmit={handleCreateRole} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Role Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. QA Engineer"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Monitoring Level</label>
                <select
                  value={newRoleLevel}
                  onChange={(e) => setNewRoleLevel(e.target.value as 'level_1' | 'level_2')}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                >
                  <option value="level_1">Level 1 — Activity Only (No Screenshots)</option>
                  <option value="level_2">Level 2 — Full Telemetry & Screenshots</option>
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsRoleModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createRoleMutation.isPending}
                  className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white shadow-md shadow-brand-500/20 hover:opacity-95 transition disabled:opacity-50"
                >
                  {createRoleMutation.isPending ? 'Creating...' : 'Create Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
