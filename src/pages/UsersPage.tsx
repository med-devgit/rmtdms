import React, { useState } from 'react';
import { User, UserRole, UserStatus } from '../types';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDate, formatDateTime } from '../lib/utils';
import {
  Users,
  UserPlus,
  Search,
  Shield,
  Edit,
  Trash2,
  CheckCircle2,
  XCircle,
  MoreHorizontal,
  Mail,
} from 'lucide-react';

export interface UsersPageProps {
  users: User[];
  onSaveUser: (user: User) => void;
  onDeleteUser: (id: string) => void;
}

export const UsersPage: React.FC<UsersPageProps> = ({ users, onSaveUser, onDeleteUser }) => {
  const { canManageUsers } = useAuth();
  const { success, error, info } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const filteredUsers = users.filter((u) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matches =
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.department?.toLowerCase().includes(q);
      if (!matches) return false;
    }
    if (roleFilter !== 'all' && u.role !== roleFilter) {
      return false;
    }
    return true;
  });

  const handleToggleStatus = (user: User) => {
    const nextStatus: UserStatus = user.status === 'active' ? 'inactive' : 'active';
    const updated = { ...user, status: nextStatus };
    onSaveUser(updated);
    info(
      `User ${nextStatus === 'active' ? 'Activated' : 'Deactivated'}`,
      `${user.name} is now ${nextStatus}.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Minimalist Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 tracking-tight">
            Team & User Management
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Manage organization members, assigned workspace roles, and access permissions.
          </p>
        </div>

        {canManageUsers && (
          <Button
            variant="primary"
            size="sm"
            leftIcon={<UserPlus className="w-3.5 h-3.5" />}
            onClick={() => setIsAddModalOpen(true)}
          >
            Invite Member
          </Button>
        )}
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-lg border border-neutral-200/80 shadow-xs overflow-hidden">
        {/* Toolbar */}
        <div className="p-3.5 border-b border-neutral-100 flex flex-col sm:flex-row items-center justify-between gap-3 bg-neutral-50/40">
          <div className="w-full sm:w-80">
            <Input
              placeholder="Search members by name or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs">
            <span className="text-neutral-500 mr-1 font-medium">Role:</span>
            {['all', 'superadmin', 'admin', 'user'].map((r) => (
              <button
                key={r}
                onClick={() => setRoleFilter(r)}
                className={`px-2.5 py-1 rounded-md capitalize text-xs font-medium transition-colors ${
                  roleFilter === r
                    ? 'bg-neutral-900 text-white'
                    : 'bg-white text-neutral-600 border border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {/* Users Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-neutral-50/60 border-b border-neutral-100 text-neutral-600">
              <tr>
                <th className="py-3 px-4 font-semibold text-neutral-700">Member</th>
                <th className="py-3 px-3 font-semibold text-neutral-700">Department</th>
                <th className="py-3 px-3 font-semibold text-neutral-700">Role</th>
                <th className="py-3 px-3 font-semibold text-neutral-700">Status</th>
                <th className="py-3 px-3 font-semibold text-neutral-700">Last Active</th>
                <th className="py-3 px-3 font-semibold text-neutral-700">Joined</th>
                <th className="py-3 px-4 text-right font-semibold text-neutral-700">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredUsers.map((member) => (
                <tr key={member.id} className="hover:bg-neutral-50/70 transition-colors">
                  {/* User Avatar & Email */}
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-full bg-neutral-900 text-white flex items-center justify-center font-bold text-xs shrink-0">
                        {member.name.charAt(0)}
                      </div>
                      <div>
                        <p className="font-semibold text-neutral-900">{member.name}</p>
                        <p className="text-neutral-500 text-[11px]">{member.email}</p>
                      </div>
                    </div>
                  </td>

                  <td className="py-3 px-3 text-neutral-600">{member.department}</td>

                  {/* Role Badge */}
                  <td className="py-3 px-3">
                    <Badge
                      variant={
                        member.role === 'superadmin'
                          ? 'error'
                          : member.role === 'admin'
                          ? 'info'
                          : 'neutral'
                      }
                      size="sm"
                    >
                      {member.role.toUpperCase()}
                    </Badge>
                  </td>

                  {/* Status Toggle Badge */}
                  <td className="py-3 px-3">
                    <button
                      onClick={() => handleToggleStatus(member)}
                      title="Toggle active status"
                      className="cursor-pointer"
                    >
                      <Badge
                        variant={
                          member.status === 'active'
                            ? 'success'
                            : member.status === 'pending'
                            ? 'warning'
                            : 'neutral'
                        }
                        size="sm"
                        dot
                      >
                        {member.status === 'active' ? 'Active' : 'Suspended'}
                      </Badge>
                    </button>
                  </td>

                  <td className="py-3 px-3 text-neutral-500 text-[11px] whitespace-nowrap">
                    {member.lastLogin ? formatDateTime(member.lastLogin) : 'Never'}
                  </td>

                  <td className="py-3 px-3 text-neutral-500 text-[11px] whitespace-nowrap">
                    {formatDate(member.createdAt)}
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setEditingUser(member)}
                        className="p-1 text-neutral-400 hover:text-neutral-900 rounded transition-colors"
                        title="Edit member privileges"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleteTargetId(member.id)}
                        className="p-1 text-neutral-400 hover:text-rose-600 rounded transition-colors"
                        title="Remove member"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit User Modal */}
      {(isAddModalOpen || editingUser) && (
        <UserModal
          isOpen={isAddModalOpen || Boolean(editingUser)}
          onClose={() => {
            setIsAddModalOpen(false);
            setEditingUser(null);
          }}
          onSave={(u) => {
            onSaveUser(u);
            success(
              editingUser ? 'User Profile Updated' : 'New Member Added',
              `${u.name} (${u.role.toUpperCase()}) saved.`
            );
            setIsAddModalOpen(false);
            setEditingUser(null);
          }}
          initialData={editingUser}
        />
      )}

      {/* Delete User Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            onDeleteUser(deleteTargetId);
            success('Member Removed', 'User has been removed from organization directory.');
            setDeleteTargetId(null);
          }
        }}
        title="Remove Member from Organization?"
        description="This will revoke all permissions and active session tokens immediately."
        confirmLabel="Remove User"
        variant="destructive"
      />
    </div>
  );
};

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (user: User) => void;
  initialData?: User | null;
}

const UserModal: React.FC<UserModalProps> = ({ isOpen, onClose, onSave, initialData }) => {
  const [name, setName] = useState(initialData?.name || '');
  const [email, setEmail] = useState(initialData?.email || '');
  const [role, setRole] = useState<UserRole>(initialData?.role || 'user');
  const [department, setDepartment] = useState(initialData?.department || 'Operations');
  const [status, setStatus] = useState<UserStatus>(initialData?.status || 'active');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email) return;

    onSave({
      id: initialData?.id || `usr_${Date.now()}`,
      name,
      email,
      role,
      department,
      status,
      lastLogin: initialData?.lastLogin || '',
      createdAt: initialData?.createdAt || new Date().toISOString(),
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialData ? 'Edit Organization Member' : 'Invite New Team Member'}
      description="Configure workspace role access, department affiliation, and status."
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Full Name"
          required
          placeholder="e.g. Jordan Miller"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <Input
          label="Corporate Email"
          type="email"
          required
          placeholder="jordan.miller@enterprise.io"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Role & Access Level"
            options={[
              { label: 'Superadmin (Account & System Control)', value: 'superadmin' },
              { label: 'Admin (Manage Data & Settings)', value: 'admin' },
              { label: 'User (Read Only)', value: 'user' },
            ]}
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
          />

          <Select
            label="Status"
            options={[
              { label: 'Active', value: 'active' },
              { label: 'Inactive / Suspended', value: 'inactive' },
              { label: 'Pending Invite', value: 'pending' },
            ]}
            value={status}
            onChange={(e) => setStatus(e.target.value as UserStatus)}
          />
        </div>

        <Input
          label="Department / Team"
          placeholder="e.g. Financial Analytics"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
        />

        <div className="flex items-center justify-end gap-2 pt-4 border-t border-neutral-100">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm">
            {initialData ? 'Save Changes' : 'Invite User'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
