import React, { useEffect, useState } from 'react';
import {
  User as UserIcon,
  KeyRound,
  Lock,
  Save,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Building2,
  Shield,
  Mail,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { updateMyProfile, changeMyPassword } from '../services/api';

export type ProfileTab = 'profile' | 'password';

interface ProfilePageProps {
  initialTab?: ProfileTab;
  onTabChange?: (tab: ProfileTab) => void;
}

function getPasswordStrength(pw: string): { label: string; colorClass: string } {
  if (!pw) return { label: 'At least 8 characters', colorClass: 'text-slate-400' };
  if (pw.length < 8) return { label: 'Too short (min 8 characters)', colorClass: 'text-red-400' };
  let score = 0;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score >= 3) return { label: 'Strong password', colorClass: 'text-emerald-400' };
  if (score >= 2) return { label: 'Fair password', colorClass: 'text-amber-400' };
  return { label: 'Weak password — mix uppercase, numbers & symbols', colorClass: 'text-amber-400' };
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  initialTab = 'profile',
  onTabChange,
}) => {
  const { user, organisation, refreshProfile, setAuthTokens } = useAuth();
  const isHrmsUser = user?.authSource === 'hrms';
  const canChangePassword = !isHrmsUser && (user?.role === 'super_admin' || user?.role === 'admin');
  const [activeTab, setActiveTab] = useState<ProfileTab>(
    initialTab === 'password' && canChangePassword ? 'password' : 'profile'
  );

  // Sync tab when opened from header dropdown
  useEffect(() => {
    setActiveTab(initialTab === 'password' && canChangePassword ? 'password' : 'profile');
  }, [initialTab, canChangePassword]);

  const switchTab = (tab: ProfileTab) => {
    if (tab === 'password' && !canChangePassword) return;
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  // Profile form state
  const [name, setName] = useState(user?.name || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [designation, setDesignation] = useState(user?.designation || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  useEffect(() => {
    setName(user?.name || '');
    setDepartment(user?.department || '');
    setDesignation(user?.designation || '');
  }, [user?.name, user?.department, user?.designation]);

  const trimmedName = name.trim();
  const trimmedDept = department.trim();
  const trimmedDesig = designation.trim();
  const isProfileDirty =
    trimmedName !== (user?.name || '') ||
    trimmedDept !== (user?.department || '') ||
    trimmedDesig !== (user?.designation || '');

  const handleProfileCancel = () => {
    setName(user?.name || '');
    setDepartment(user?.department || '');
    setDesignation(user?.designation || '');
    setProfileError(null);
    setProfileSuccess(null);
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setProfileError('Full name must be between 2 and 80 characters.');
      return;
    }

    setProfileSaving(true);
    try {
      await updateMyProfile({
        name: trimmedName,
        department: trimmedDept,
        designation: trimmedDesig,
      });
      await refreshProfile();
      setProfileSuccess('Profile updated successfully.');
      setTimeout(() => setProfileSuccess(null), 4000);
    } catch (err: any) {
      setProfileError(err.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const strength = getPasswordStrength(newPassword);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (!currentPassword) {
      setPwError('Current password is required.');
      return;
    }
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword === currentPassword) {
      setPwError('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }

    setPwSaving(true);
    try {
      const result = await changeMyPassword({ currentPassword, newPassword });
      if (result?.tokens?.accessToken) {
        setAuthTokens(result.tokens);
      }
      await refreshProfile();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess('Your password has been updated successfully.');
      setTimeout(() => setPwSuccess(null), 5000);
    } catch (err: any) {
      setPwError(err.message || 'Failed to change password.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl gradient-brand flex items-center justify-center font-bold text-base text-white shadow-lg shadow-brand-500/20 shrink-0">
            {user?.name ? user.name.substring(0, 2).toUpperCase() : 'US'}
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">My Profile</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Manage your personal details and account security settings
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center p-1 rounded-xl bg-slate-900 border border-slate-800 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => switchTab('profile')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'profile'
                ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserIcon className="w-3.5 h-3.5" />
            Profile
          </button>
          {canChangePassword && (
            <button
              type="button"
              onClick={() => switchTab('password')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'password'
                  ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Change Password
            </button>
          )}
        </div>
      </div>

      {/* Profile Tab */}
      {activeTab === 'profile' && (
        <form
          onSubmit={handleProfileSave}
          className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-6 space-y-5 backdrop-blur-sm shadow-xl"
        >
          {profileSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{profileSuccess}</span>
            </div>
          )}

          {profileError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-2.5 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Full Name <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setProfileError(null);
                }}
                placeholder="Enter your full name"
                className="w-full px-3.5 py-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Department</label>
              <input
                type="text"
                maxLength={80}
                value={department}
                onChange={(e) => {
                  setDepartment(e.target.value);
                  setProfileError(null);
                }}
                placeholder="e.g. Engineering"
                className="w-full px-3.5 py-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Designation</label>
              <input
                type="text"
                maxLength={80}
                value={designation}
                onChange={(e) => {
                  setDesignation(e.target.value);
                  setProfileError(null);
                }}
                placeholder="e.g. Senior Developer"
                className="w-full px-3.5 py-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 transition"
              />
            </div>
          </div>

          {/* Read-only fields */}
          <div className="pt-4 border-t border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Account & Organisation Details</span>
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Lock className="w-3 h-3" />
                Contact your admin to change this
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span className="flex items-center gap-1">
                    <Mail className="w-3 h-3" /> Email
                  </span>
                  <Lock className="w-3 h-3 text-slate-500" />
                </div>
                <p className="text-xs font-medium text-slate-200 truncate">{user?.email || '—'}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span className="flex items-center gap-1">
                    <Shield className="w-3 h-3" /> Role
                  </span>
                  <Lock className="w-3 h-3 text-slate-500" />
                </div>
                <p className="text-xs font-medium text-slate-200 capitalize">{user?.role || '—'}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span className="flex items-center gap-1">
                    <Building2 className="w-3 h-3" /> Organisation
                  </span>
                  <Lock className="w-3 h-3 text-slate-500" />
                </div>
                <p className="text-xs font-medium text-slate-200 truncate">{organisation?.name || '—'}</p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleProfileCancel}
              disabled={!isProfileDirty || profileSaving}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isProfileDirty || profileSaving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl gradient-brand text-white text-xs font-semibold shadow-lg shadow-brand-500/20 hover:opacity-95 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5" />
              {profileSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Change Password Tab */}
      {isHrmsUser && (
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 text-xs text-slate-300 flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Password is managed in HRMS</span>
        </div>
      )}
      {activeTab === 'password' && !isHrmsUser && (
        <form
          onSubmit={handlePasswordSubmit}
          className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-6 space-y-4 backdrop-blur-sm shadow-xl"
        >
          {pwSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{pwSuccess}</span>
            </div>
          )}

          {pwError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-2.5 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{pwError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Current Password</label>
            <div className="relative">
              <input
                type={showCurrentPw ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPwError(null);
                }}
                placeholder="Enter current password"
                className="w-full pl-3.5 pr-10 py-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((v) => !v)}
                aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">New Password</label>
            <div className="relative">
              <input
                type={showNewPw ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPwError(null);
                }}
                placeholder="Enter new password (min 8 characters)"
                className="w-full pl-3.5 pr-10 py-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowNewPw((v) => !v)}
                aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className={`text-[11px] mt-1 ${strength.colorClass}`}>{strength.label}</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Confirm New Password</label>
            <div className="relative">
              <input
                type={showConfirmPw ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setPwError(null);
                }}
                placeholder="Re-enter new password"
                className="w-full pl-3.5 pr-10 py-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPw((v) => !v)}
                aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end pt-2">
            <button
              type="submit"
              disabled={pwSaving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-brand text-white text-xs font-semibold shadow-lg shadow-brand-500/20 hover:opacity-95 transition disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {pwSaving ? 'Updating Password...' : 'Update Password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
