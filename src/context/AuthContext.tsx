import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import { storage } from '../services/storage';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  login: (username: string, password?: string, remember?: boolean) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  updateProfile: (updated: Partial<User>) => void;
  canEdit: boolean;
  canDelete: boolean;
  canManageUsers: boolean;
  canManageApis: boolean;
  canImport: boolean;
  canExport: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  useEffect(() => {
    localStorage.removeItem('dms_current_user_session_v2');
    let cancelled = false;
    const restoreSession = async () => {
      if (!api.hasAuthToken()) {
        if (!cancelled) setIsAuthLoading(false);
        return;
      }
      try {
        const result = await api.getSession();
        if (!cancelled) setUser(result.user);
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setIsAuthLoading(false);
      }
    };
    const handleExpiredSession = () => {
      setUser(null);
      setIsAuthLoading(false);
    };
    const handleRequiredPasswordChange = () => {
      setUser((currentUser) => currentUser ? { ...currentUser, mustChangePassword: true } : null);
    };
    window.addEventListener('dms:auth-expired', handleExpiredSession);
    window.addEventListener('dms:password-change-required', handleRequiredPasswordChange);
    void restoreSession();
    return () => {
      cancelled = true;
      window.removeEventListener('dms:auth-expired', handleExpiredSession);
      window.removeEventListener('dms:password-change-required', handleRequiredPasswordChange);
    };
  }, []);

  const login = async (username: string, password?: string, remember = false) => {
    try {
      const result = await api.loginAccount(username, password || '');
      api.setAuthToken(result.token, remember);
      setUser(result.user);
      return { success: true };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Invalid username or password.' };
    }
  };

  const logout = () => {
    if (user) {
      storage.addLog({
        user: user.name,
        userEmail: user.email,
        action: 'Authentication Logout',
        target: 'Ended Session',
        type: 'auth',
      });
    }
    setUser(null);
    api.clearAuthToken();
  };

  const updateProfile = (updated: Partial<User>) => {
    if (!user) return;
    const modified = { ...user, ...updated };
    setUser(modified);
    storage.saveUser(modified);
  };

  const role = user?.role || 'user';
  const canEdit = role === 'superadmin' || role === 'admin';
  const canDelete = role === 'superadmin' || role === 'admin';
  const canManageUsers = role === 'superadmin';
  const canManageApis = role === 'superadmin' || role === 'admin';
  const canImport = role === 'superadmin' || role === 'admin';
  const canExport = true; // all can export

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isAuthLoading,
        login,
        logout,
        updateProfile,
        canEdit,
        canDelete,
        canManageUsers,
        canManageApis,
        canImport,
        canExport,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
