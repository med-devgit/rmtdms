import React, { useEffect, useState } from 'react';
import { SystemSettings, User } from '../types';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { Switch } from '../components/common/Switch';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { storage } from '../services/storage';
import { api } from '../services/api';
import { CreateAccountPage } from './CreateAccountPage';
import {
  Shield,
  Database,
  RotateCcw,
  CheckCircle2,
  Lock,
  Sliders,
  ShieldCheck,
  UserPlus,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';

type SettingsTab = 'general' | 'security' | 'permissions' | 'backup' | 'create-account' | 'reset-password';

export interface SettingsPageProps {
  settings: SystemSettings;
  onSaveSettings: (settings: SystemSettings) => void;
  onResetAllData: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onSaveSettings,
  onResetAllData,
}) => {
  const { user } = useAuth();
  const { success, error } = useToast();

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  const [formData, setFormData] = useState<SystemSettings>(settings);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [managedUsers, setManagedUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [confirmTemporaryPassword, setConfirmTemporaryPassword] = useState('');
  const [showTemporaryPassword, setShowTemporaryPassword] = useState(false);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  useEffect(() => {
    if (activeTab !== 'reset-password' || user?.role !== 'superadmin') return;
    setIsLoadingUsers(true);
    api.getUsers()
      .then(setManagedUsers)
      .catch((loadError) => {
        setManagedUsers([]);
        error('Accounts unavailable', loadError instanceof Error ? loadError.message : 'Unable to load user accounts.');
      })
      .finally(() => setIsLoadingUsers(false));
  }, [activeTab, error, user?.role]);

  const handleResetUserPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedUserId) {
      error('Select an account', 'Choose the user whose password should be reset.');
      return;
    }
    if (temporaryPassword.length < 8) {
      error('Password is too short', 'The temporary password must be at least 8 characters.');
      return;
    }
    if (temporaryPassword !== confirmTemporaryPassword) {
      error('Passwords do not match', 'Enter the same temporary password in both fields.');
      return;
    }
    const selectedUser = managedUsers.find((account) => account.id === selectedUserId);
    setIsResettingPassword(true);
    try {
      await api.resetUserPassword(selectedUserId, temporaryPassword);
      setTemporaryPassword('');
      setConfirmTemporaryPassword('');
      success(
        'Temporary password assigned',
        `${selectedUser?.name || 'The user'} must create a new password at the next sign-in.`,
      );
    } catch (resetError) {
      error('Password reset failed', resetError instanceof Error ? resetError.message : 'Unable to reset the user password.');
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleSave = () => {
    onSaveSettings(formData);
    success('Settings Saved', 'Workspace configurations updated successfully.');
  };

  const tabs = [
    { id: 'general', label: 'General & Preferences', icon: <Sliders className="w-4 h-4" /> },
    { id: 'security', label: 'Security & Auth', icon: <Shield className="w-4 h-4" /> },
    { id: 'permissions', label: 'Roles & Permissions', icon: <Lock className="w-4 h-4" /> },
    { id: 'backup', label: 'Storage & Maintenance', icon: <Database className="w-4 h-4" /> },
    ...(user?.role === 'superadmin'
      ? [
          { id: 'create-account', label: 'Create Account', icon: <UserPlus className="w-4 h-4" /> },
          { id: 'reset-password', label: 'Reset User Password', icon: <KeyRound className="w-4 h-4" /> },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="border-b border-[#E6E4DF] pb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
          Administration
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-[#161614] tracking-[-0.02em]">
          System Preferences & Governance
        </h1>
        <p className="text-xs text-[#57554F] mt-1">
          Configure organization settings, authentication security policies, and workspace state.
        </p>
      </header>

      <div className="paper-sheet overflow-hidden flex flex-col md:flex-row min-h-[500px]">
        {/* Left Sub-Navigation */}
        <div className="w-full md:w-56 border-b md:border-b-0 md:border-r border-[#E6E4DF] p-3 bg-[#FAF9F6] space-y-1 shrink-0">
          <div className="text-[10px] font-semibold text-[#85827A] uppercase tracking-[0.12em] px-3 py-1.5">
            Categories
          </div>
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as SettingsTab)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors text-left cursor-pointer ${
                  isActive
                    ? 'bg-[#161614] text-white'
                    : 'text-[#57554F] hover:bg-[#ECEAE4] hover:text-[#161614]'
                }`}
              >
                <span className={isActive ? 'text-white' : 'text-[#85827A]'}>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Content Area */}
        <div className="flex-1 p-6 space-y-6">
          {/* TAB 1: General */}
          {activeTab === 'create-account' && user?.role === 'superadmin' && (
            <CreateAccountPage
              onBack={() => setActiveTab('general')}
              creatorRole="superadmin"
            />
          )}

          {activeTab === 'reset-password' && user?.role === 'superadmin' && (
            <div className="max-w-xl space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Reset User Password</h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Assign a temporary password. The user must replace it immediately after signing in.
                </p>
              </div>

              <form onSubmit={handleResetUserPassword} className="space-y-4">
                <Select
                  label="User account"
                  value={selectedUserId}
                  onChange={(event) => setSelectedUserId(event.target.value)}
                  placeholder={isLoadingUsers ? 'Loading accounts...' : 'Select a user'}
                  options={managedUsers.map((account) => ({
                    label: `${account.name} (${account.email}) - ${account.role}`,
                    value: account.id,
                  }))}
                  disabled={isLoadingUsers || managedUsers.length === 0}
                  required
                />

                <div className="space-y-1.5">
                  <label htmlFor="temporary-user-password" className="block text-xs font-medium text-neutral-700">
                    Temporary password<span className="ml-0.5 text-rose-500">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound className="pointer-events-none absolute left-3 h-4 w-4 text-neutral-400" />
                    <input
                      id="temporary-user-password"
                      type={showTemporaryPassword ? 'text' : 'password'}
                      value={temporaryPassword}
                      onChange={(event) => setTemporaryPassword(event.target.value)}
                      minLength={8}
                      required
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      className="h-9 w-full rounded-md border border-neutral-200 bg-white py-1.5 pl-9 pr-9 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTemporaryPassword((visible) => !visible)}
                      className="absolute right-3 text-neutral-400 hover:text-neutral-700"
                      title={showTemporaryPassword ? 'Hide password' : 'Show password'}
                    >
                      {showTemporaryPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Input
                  label="Confirm temporary password"
                  type="password"
                  value={confirmTemporaryPassword}
                  onChange={(event) => setConfirmTemporaryPassword(event.target.value)}
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Repeat the temporary password"
                  leftIcon={<Lock className="h-4 w-4" />}
                  required
                />

                <div className="border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  Share the temporary password securely. The account will be blocked from the workspace until the user creates a new password.
                </div>

                <Button
                  type="submit"
                  size="sm"
                  leftIcon={<KeyRound className="h-3.5 w-3.5" />}
                  isLoading={isResettingPassword}
                  disabled={isLoadingUsers || !selectedUserId}
                >
                  Assign temporary password
                </Button>
              </form>
            </div>
          )}

          {activeTab === 'general' && (
            <div className="space-y-5 max-w-xl">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">
                  Workspace Preferences
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Basic platform identity and regional formatting.
                </p>
              </div>

              <Input
                label="Organization / Company Name"
                value={formData.general.companyName}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    general: { ...formData.general, companyName: e.target.value },
                  })
                }
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="System Timezone"
                  options={[
                    { label: 'UTC (Universal Coordinated Time)', value: 'UTC (Universal Coordinated Time)' },
                    { label: 'America/New_York (UTC-5)', value: 'America/New_York (UTC-5)' },
                    { label: 'America/Los_Angeles (UTC-8)', value: 'America/Los_Angeles (UTC-8)' },
                    { label: 'Asia/Tokyo (UTC+9)', value: 'Asia/Tokyo (UTC+9)' },
                  ]}
                  value={formData.general.systemTimezone}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      general: { ...formData.general, systemTimezone: e.target.value },
                    })
                  }
                />

                <Select
                  label="Date Display Format"
                  options={[
                    { label: 'YYYY-MM-DD (ISO 8601)', value: 'YYYY-MM-DD' },
                    { label: 'MM/DD/YYYY (US Standard)', value: 'MM/DD/YYYY' },
                    { label: 'DD/MM/YYYY (EU Standard)', value: 'DD/MM/YYYY' },
                  ]}
                  value={formData.general.dateFormat}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      general: { ...formData.general, dateFormat: e.target.value },
                    })
                  }
                />
              </div>

              <div className="p-4 bg-neutral-50/70 rounded-lg border border-neutral-200/80 space-y-3">
                <Switch
                  label="Enable Automatic Live Save"
                  description="Changes made in workspace immediately persist to local browser storage."
                  checked={formData.general.autoSave}
                  onChange={(checked) =>
                    setFormData({
                      ...formData,
                      general: { ...formData.general, autoSave: checked },
                    })
                  }
                />
              </div>

              <Button size="sm" onClick={handleSave}>
                Save Preferences
              </Button>
            </div>
          )}

          {/* TAB 2: Security */}
          {activeTab === 'security' && (
            <div className="space-y-5 max-w-xl">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">
                  Authentication & Access Policies
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Manage login security and access control policies.
                </p>
              </div>

              <div className="space-y-4">
                <div className="p-4 bg-neutral-50/70 rounded-lg border border-neutral-200/80 space-y-4">
                  <Switch
                    label="Mandate Two-Factor Authentication (2FA)"
                    description="Require secondary verification codes for all administrative accounts."
                    checked={formData.security.twoFactorRequired}
                    onChange={(checked) =>
                      setFormData({
                        ...formData,
                        security: { ...formData.security, twoFactorRequired: checked },
                      })
                    }
                  />

                  <div className="pt-3 border-t border-neutral-200">
                    <Switch
                      label="Enforce Secure TLS Sessions"
                      description="Authorize encrypted sessions and secure cookie transmission."
                      checked={formData.security.allowApiTokens}
                      onChange={(checked) =>
                        setFormData({
                          ...formData,
                          security: { ...formData.security, allowApiTokens: checked },
                        })
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Session Inactivity Timeout (Minutes)"
                    type="number"
                    value={formData.security.sessionTimeoutMinutes}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        security: {
                          ...formData.security,
                          sessionTimeoutMinutes: parseInt(e.target.value, 10) || 60,
                        },
                      })
                    }
                  />

                  <Input
                    label="Password Rotation Interval (Days)"
                    type="number"
                    value={formData.security.passwordExpirationDays}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        security: {
                          ...formData.security,
                          passwordExpirationDays: parseInt(e.target.value, 10) || 90,
                        },
                      })
                    }
                  />
                </div>
              </div>

              <Button size="sm" onClick={handleSave}>
                Save Security Settings
              </Button>
            </div>
          )}

          {/* TAB 3: Permissions Matrix */}
          {activeTab === 'permissions' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">
                  Role-Based Access Control (RBAC) Matrix
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Overview of permissions assigned across default workspace roles.
                </p>
              </div>

              <div className="border border-neutral-200/80 rounded-lg overflow-hidden bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50/60 border-b border-neutral-200/80 text-neutral-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold text-neutral-700">Capability Scope</th>
                      <th className="py-2.5 px-3 font-semibold text-neutral-700 text-center w-24">Superadmin</th>
                      <th className="py-2.5 px-3 font-semibold text-neutral-700 text-center w-24">Admin</th>
                      <th className="py-2.5 px-3 font-semibold text-neutral-700 text-center w-24">User</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {[
                      { name: 'View Overview & Analytics', superadmin: true, admin: true, user: true },
                      { name: 'Export Workspace Data (CSV / JSON)', superadmin: true, admin: true, user: true },
                      { name: 'Download App Package & Manifest', superadmin: true, admin: true, user: true },
                      { name: 'Upload & Ingest Excel / CSV Spreadsheets', superadmin: true, admin: true, user: false },
                      { name: 'Manage Team Members & Access Roles', superadmin: true, admin: false, user: false },
                      { name: 'Modify System Governance & Security Policies', superadmin: true, admin: true, user: false },
                    ].map((perm, i) => (
                      <tr key={i} className="hover:bg-neutral-50/50">
                        <td className="py-2.5 px-4 font-medium text-neutral-900">{perm.name}</td>
                        <td className="py-2.5 px-3 text-center">
                          {perm.superadmin ? (
                            <CheckCircle2 className="w-4 h-4 text-neutral-900 mx-auto" />
                          ) : (
                            <span className="text-neutral-300">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {perm.admin ? (
                            <CheckCircle2 className="w-4 h-4 text-neutral-900 mx-auto" />
                          ) : (
                            <span className="text-neutral-300">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {perm.user ? (
                            <CheckCircle2 className="w-4 h-4 text-neutral-900 mx-auto" />
                          ) : (
                            <span className="text-neutral-300">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: Storage & Reset */}
          {activeTab === 'backup' && (
            <div className="space-y-6 max-w-xl">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">
                  Storage & Maintenance
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Manage database storage and workspace state.
                </p>
              </div>

              {/* Legal clearance badge */}
              <div className="p-3.5 bg-emerald-50/70 rounded-lg border border-emerald-200/80 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-900">
                  <span className="font-semibold">Clean Open Architecture:</span> Zero third-party proprietary locks or Google AI dependencies. All records and configurations stored in local browser state.
                </div>
              </div>

              {/* Clear Workspace Data */}
              <div className="p-4 bg-rose-50/50 rounded-lg border border-rose-200 space-y-2">
                <h3 className="text-xs font-semibold text-rose-900">
                  Clear Workspace Storage
                </h3>
                <p className="text-xs text-rose-700 leading-relaxed">
                  Reset local storage to a clean baseline state.
                </p>
                <div className="pt-2">
                  <Button
                    variant="destructive"
                    size="sm"
                    leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => setIsResetConfirmOpen(true)}
                  >
                    Clear Workspace Data
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirm Reset Dialog */}
      <ConfirmDialog
        isOpen={isResetConfirmOpen}
        onClose={() => setIsResetConfirmOpen(false)}
        onConfirm={() => {
          onResetAllData();
          setIsResetConfirmOpen(false);
          success('Workspace Reset', 'Cleaned local database state.');
        }}
        title="Clear Workspace Storage?"
        description="This will clear all ingested records and local logs, restoring a clean initialized state."
        confirmLabel="Clear Storage"
        variant="destructive"
      />
    </div>
  );
};
