import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Layers, Lock, UserPlus, UserRound } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';
import { UserRole } from '../types';

interface CreateAccountPageProps {
  onBack: () => void;
  creatorRole: UserRole;
}

export const CreateAccountPage: React.FC<CreateAccountPageProps> = ({ onBack, creatorRole }) => {
  const { success, error } = useToast();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [department, setDepartment] = useState('');
  const [role, setRole] = useState<UserRole>('user');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirmPassword) {
      error('Passwords do not match', 'Enter the same password in both fields.');
      return;
    }
    setIsLoading(true);
    try {
      await api.registerAccount({ name, username, password, department, role, createdByRole: creatorRole });
      success('Account created', 'Use your temporary password to sign in. You will be asked to change it first.');
      onBack();
    } catch (registrationError) {
      error('Account creation failed', registrationError instanceof Error ? registrationError.message : 'Unable to create account.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-center items-center p-4 bg-[#FAF9F6] antialiased">
      <div className="w-full max-w-[420px] space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-10 h-10 rounded-lg bg-[#161614] text-white flex items-center justify-center shadow-[0_1px_2px_rgba(22,22,20,0.08)]">
            <Layers className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#161614]">Create an account</h1>
          <p className="text-xs text-[#57554F] max-w-xs leading-relaxed">Create a workspace account. First sign-in will require a new password.</p>
        </div>

        <div className="bg-white rounded-lg border border-[#E6E4DF] shadow-[0_1px_3px_rgba(22,22,20,0.04)] p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input label="Full name" placeholder="Your full name" value={name} onChange={(event) => setName(event.target.value)} leftIcon={<UserPlus className="w-4 h-4" />} required />
            <Input label="Username" placeholder="e.g. jordan.miller" value={username} onChange={(event) => setUsername(event.target.value)} leftIcon={<UserRound className="w-4 h-4" />} required />
            <Input label="Department" placeholder="Operations" value={department} onChange={(event) => setDepartment(event.target.value)} required />
            <label className="block text-xs font-medium text-[#57554F]">Account role
              <select value={role} onChange={(event) => setRole(event.target.value as UserRole)} className="mt-1.5 h-9 w-full rounded-md border border-[#E6E4DF] hover:border-[#CFCBC3] bg-white px-3 text-sm text-[#161614] focus:border-[#161614] focus:outline-none">
                <option value="admin">Admin</option>
                <option value="user">User</option>
              </select>
            </label>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#57554F]">Temporary password</label>
              <div className="relative flex items-center">
                <Lock className="absolute left-3 w-4 h-4 text-[#85827A]" />
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" minLength={8} required className="w-full h-9 rounded-md border border-[#E6E4DF] hover:border-[#CFCBC3] bg-white pl-9 pr-9 py-1.5 text-sm text-[#161614] focus:outline-none focus:ring-1 focus:ring-[#161614]" />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} className="absolute right-3 text-[#85827A] hover:text-[#161614] cursor-pointer" title={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
              </div>
            </div>
            <Input label="Confirm password" type="password" placeholder="Repeat the temporary password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} leftIcon={<Lock className="w-4 h-4" />} minLength={8} required />
            <Button type="submit" variant="primary" className="w-full justify-center h-9 text-xs" isLoading={isLoading} rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>Create account</Button>
            <Button type="button" variant="ghost" className="w-full justify-center h-9 text-xs" onClick={onBack} leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}>Back to sign in</Button>
          </form>
        </div>
      </div>
    </div>
  );
};
