import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Layers, Lock } from 'lucide-react';
import { Button } from '../components/common/Button';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';

export const ChangePasswordPage: React.FC = () => {
  const { user, updateProfile } = useAuth();
  const { success, error } = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    if (newPassword !== confirmPassword) {
      error('Passwords do not match', 'Enter the same new password in both fields.');
      return;
    }
    setIsLoading(true);
    try {
      await api.changePassword(user.id, currentPassword, newPassword);
      updateProfile({ mustChangePassword: false });
      success('Password updated', 'Your account is ready to use.');
    } catch (passwordError) {
      error('Password update failed', passwordError instanceof Error ? passwordError.message : 'Unable to update password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-center items-center p-4 bg-[#FAF9F6] antialiased">
      <div className="w-full max-w-[400px] space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-10 h-10 rounded-lg bg-[#161614] text-white flex items-center justify-center shadow-[0_1px_2px_rgba(22,22,20,0.08)]"><Layers className="w-5 h-5" /></div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#161614]">Change your password</h1>
          <p className="text-xs text-[#57554F] max-w-xs leading-relaxed">For security, create a new password before accessing the workspace.</p>
        </div>
        <div className="bg-white rounded-lg border border-[#E6E4DF] shadow-[0_1px_3px_rgba(22,22,20,0.04)] p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <PasswordField label="Current password" value={currentPassword} onChange={setCurrentPassword} visible={showPasswords} />
            <PasswordField label="New password" value={newPassword} onChange={setNewPassword} visible={showPasswords} minLength={8} />
            <PasswordField label="Confirm new password" value={confirmPassword} onChange={setConfirmPassword} visible={showPasswords} minLength={8} />
            <button type="button" onClick={() => setShowPasswords((visible) => !visible)} className="text-xs text-[#57554F] hover:text-[#161614] cursor-pointer">{showPasswords ? 'Hide passwords' : 'Show passwords'}</button>
            <Button type="submit" variant="primary" className="w-full justify-center h-9 text-xs" isLoading={isLoading} rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>Update password</Button>
          </form>
        </div>
      </div>
    </div>
  );
};

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  minLength?: number;
}

const PasswordField: React.FC<PasswordFieldProps> = ({ label, value, onChange, visible, minLength }) => (
  <div className="space-y-1.5">
    <label className="block text-xs font-medium text-[#57554F]">{label}</label>
    <div className="relative flex items-center">
      <Lock className="absolute left-3 w-4 h-4 text-[#85827A]" />
      <input type={visible ? 'text' : 'password'} value={value} onChange={(event) => onChange(event.target.value)} minLength={minLength} required className="w-full h-9 rounded-md border border-[#E6E4DF] hover:border-[#CFCBC3] bg-white pl-9 pr-3 py-1.5 text-sm text-[#161614] focus:outline-none focus:ring-1 focus:ring-[#161614] focus:border-[#161614] transition-colors" />
    </div>
  </div>
);
