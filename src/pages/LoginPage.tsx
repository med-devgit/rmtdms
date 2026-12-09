import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Input } from '../components/common/Input';
import { Button } from '../components/common/Button';
import { Checkbox } from '../components/common/Checkbox';
import { Eye, EyeOff, Lock, UserRound, Layers, ArrowRight, ShieldCheck } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { success, error } = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username) {
      error('Username required', 'Please enter your registered username.');
      return;
    }

    setIsLoading(true);
    const res = await login(username, password, rememberMe);
    setIsLoading(false);

    if (res.success) {
      success('Signed In Successfully', 'Welcome back to rmtDMS.');
    } else {
      error('Authentication Failed', res.error || 'Invalid username or password.');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-center items-center p-4 bg-[#FAF9F6] antialiased">
      <div className="w-full max-w-[400px] space-y-6">
        {/* Brand Logo & Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-10 h-10 rounded-lg bg-[#161614] text-white flex items-center justify-center shadow-[0_1px_2px_rgba(22,22,20,0.08)] mb-1">
            <Layers className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#161614]">
            Sign in to rmtDMS
          </h1>
          <p className="text-xs text-[#57554F] max-w-xs leading-relaxed">
            Enter your administrator credentials to access the workspace.
          </p>
        </div>

        {/* Login Form Card */}
        <div className="bg-white rounded-lg border border-[#E6E4DF] shadow-[0_1px_3px_rgba(22,22,20,0.04)] p-6 space-y-5">
          <form onSubmit={handleLogin} className="space-y-4">
            <Input
              label="Username"
              type="text"
              placeholder="Enter your username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              leftIcon={<UserRound className="w-4 h-4" />}
              required
            />

            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="block text-xs font-medium text-[#57554F]">
                  Password
                </label>
              </div>
              <div className="relative flex items-center">
                <div className="absolute left-3 flex items-center pointer-events-none text-[#85827A]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className="w-full h-9 rounded-md border border-[#E6E4DF] hover:border-[#CFCBC3] bg-white pl-9 pr-9 py-1.5 text-sm text-[#161614] placeholder:text-[#9A978F] focus:outline-none focus:ring-1 focus:ring-[#161614] focus:border-[#161614] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 text-[#85827A] hover:text-[#161614] p-0.5 cursor-pointer"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Checkbox
                label="Remember this device for 30 days"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full justify-center h-9 text-xs font-medium"
              isLoading={isLoading}
              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
            >
              Sign In to Console
            </Button>
          </form>
        </div>

        {/* Footer info */}
        <div className="text-center text-[11px] text-[#85827A] flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#85827A]" />
          <span>Encrypted TLS · Role-Based Access Control</span>
        </div>
      </div>
    </div>
  );
};
