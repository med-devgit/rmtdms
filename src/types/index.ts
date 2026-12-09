import type { ReactNode } from 'react';

export type UserRole = 'superadmin' | 'admin' | 'user';

export type UserStatus = 'active' | 'inactive' | 'pending';

export interface User {
  id: string;
  name: string;
  username?: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  avatar?: string;
  department: string;
  lastLogin: string;
  createdAt: string;
  mustChangePassword?: boolean;
}

export type RecordCategory = 'Software' | 'Hardware' | 'Consulting' | 'Subscription' | 'Infrastructure' | 'Support';
export type RecordStatus = 'Active' | 'Draft' | 'Archived' | 'Pending Review' | 'Cancelled';
export type PriorityLevel = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface DataRecord {
  id: string;
  sku: string;
  name: string;
  category: RecordCategory;
  price: number;
  stock: number;
  status: RecordStatus;
  priority: PriorityLevel;
  customer: string;
  email: string;
  updatedAt: string;
  createdAt: string;
  tags: string[];
  notes?: string;
  customFields?: Record<string, string>;
}

export interface ContactBatch {
  id: string;
  name: string;
  description: string;
  owner: string;
  updatedAt: string;
  year?: number;
  records: DataRecord[];
  accent: string;
  hiddenColumns?: string[];
  groups?: ContactGroup[];
}

export interface ContactGroup {
  id: string;
  name: string;
  records: DataRecord[];
  recordStatuses?: Record<string, GroupRecordStatus>;
}

export type GroupRecordStatus = 'No action' | 'For checking' | 'Enrolled';

export interface ImportPreviewItem {
  _rowId: string;
  _isValid: boolean;
  _errors: Record<string, string>;
  _duplicateReasons?: string[];
  sku: string;
  name: string;
  category: string;
  price: number | string;
  stock: number | string;
  status: string;
  priority: string;
  customer: string;
  email: string;
  [key: string]: any;
}

export interface ActivityLog {
  id: string;
  user: string;
  userEmail: string;
  action: string;
  target: string;
  timestamp: string;
  type: 'create' | 'update' | 'delete' | 'import' | 'auth' | 'api';
  details?: string;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export interface SystemSettings {
  general: {
    companyName: string;
    systemTimezone: string;
    dateFormat: string;
    density: 'compact' | 'comfortable';
    autoSave: boolean;
  };
  security: {
    twoFactorRequired: boolean;
    sessionTimeoutMinutes: number;
    passwordExpirationDays: number;
    allowApiTokens: boolean;
  };
  notifications: {
    emailAlerts: boolean;
    dataImportAlerts: boolean;
    apiFailureAlerts: boolean;
    weeklySummary: boolean;
  };
}
