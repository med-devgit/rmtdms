import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from './Modal';
import { Input } from './Input';
import { Button } from './Button';
import { Badge } from './Badge';
import { User, Shield, Key, Clock, Building2 } from 'lucide-react';
import { formatDate } from '../../lib/utils';

export interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({ isOpen, onClose }) => {
  const { user, updateProfile } = useAuth();
  const { success } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [isSaving, setIsSaving] = useState(false);

  if (!user) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setTimeout(() => {
      updateProfile({ name, department });
      setIsSaving(false);
      success('Profile updated', 'Your user information was saved successfully.');
      onClose();
    }, 250);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="User Profile & Credentials"
      description="Manage your enterprise account information, assigned roles, and session security."
      maxWidth="md"
    >
      <form onSubmit={handleSave} className="space-y-4 text-xs">
        {/* Header Avatar & Identity */}
        <div className="flex items-center gap-3 p-3.5 bg-[#FAF9F6] rounded-lg border border-[#E6E4DF]">
          <div className="w-11 h-11 rounded-md bg-[#161614] text-white flex items-center justify-center font-semibold text-sm shrink-0">
            {user.name.charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-sm text-[#161614] truncate">{user.name}</h3>
            <p className="text-[#57554F] truncate">@{user.username || user.email}</p>
            <div className="flex items-center gap-2 mt-1">
              <Badge variant={user.role === 'superadmin' ? 'error' : user.role === 'admin' ? 'info' : 'neutral'} size="sm">
                Role: {user.role.toUpperCase()}
              </Badge>
              <span className="text-[10px] font-mono text-[#85827A]">ID: {user.id}</span>
            </div>
          </div>
        </div>

        <Input
          label="Full Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <Input
          label="Department / Unit"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          placeholder="e.g. Infrastructure & Operations"
        />

        <div className="p-3 bg-neutral-50 rounded-lg space-y-2 border border-neutral-100">
          <div className="flex justify-between items-center text-neutral-600">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              Account Created
            </span>
            <span className="font-medium text-neutral-800">{formatDate(user.createdAt)}</span>
          </div>
          <div className="flex justify-between items-center text-neutral-600">
            <span className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-neutral-400" />
              Status
            </span>
            <Badge variant="success" size="sm" dot>Active</Badge>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" size="sm" isLoading={isSaving}>
            Save Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
};
