import { DataRecord, RecordStatus, User, ActivityLog, SystemSettings } from '../types';
import { createRecordId } from '../lib/utils';

const STORAGE_KEYS = {
  RECORDS: 'dms_data_records_v2',
  USERS: 'dms_users_v2',
  LOGS: 'dms_activity_logs_v2',
  SETTINGS: 'dms_system_settings_v2',
};

export const INITIAL_USERS: User[] = [];

export const INITIAL_RECORDS: DataRecord[] = [];

export const INITIAL_LOGS: ActivityLog[] = [];

export const INITIAL_SETTINGS: SystemSettings = {
  general: {
    companyName: '',
    systemTimezone: 'UTC (Universal Coordinated Time)',
    dateFormat: 'YYYY-MM-DD',
    density: 'comfortable',
    autoSave: true,
  },
  security: {
    twoFactorRequired: true,
    sessionTimeoutMinutes: 60,
    passwordExpirationDays: 90,
    allowApiTokens: true,
  },
  notifications: {
    emailAlerts: true,
    dataImportAlerts: true,
    apiFailureAlerts: true,
    weeklySummary: false,
  },
};

class StorageService {
  getRecords(): DataRecord[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.RECORDS);
      if (!data) {
        return INITIAL_RECORDS;
      }
      return JSON.parse(data);
    } catch {
      return INITIAL_RECORDS;
    }
  }

  setRecords(records: DataRecord[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(records));
    } catch (e) {
      console.error('Failed to save records to localStorage', e);
    }
  }

  saveRecord(record: DataRecord): DataRecord[] {
    const records = this.getRecords();
    const existingIndex = records.findIndex((r) => r.id === record.id);
    let updated: DataRecord[];
    const now = new Date().toISOString();

    if (existingIndex >= 0) {
      const updatedRecord = { ...record, updatedAt: now };
      updated = [...records];
      updated[existingIndex] = updatedRecord;
      this.setRecords(updated);
      this.addLog('Current User', 'Updated Record', record.name);
      return updated;
    } else {
      const newRecord = {
        ...record,
        id: record.id || createRecordId(),
        createdAt: record.createdAt || now,
        updatedAt: now,
      };
      updated = [newRecord, ...records];
      this.setRecords(updated);
      this.addLog('Current User', 'Created Record', newRecord.name);
      return updated;
    }
  }

  deleteRecords(ids: string[]): DataRecord[] {
    const records = this.getRecords();
    const count = ids.length;
    const updated = records.filter((r) => !ids.includes(r.id));
    this.setRecords(updated);
    this.addLog(
      'Current User',
      `Deleted ${count} record${count > 1 ? 's' : ''}`,
      `IDs: ${ids.slice(0, 3).join(', ')}${ids.length > 3 ? '...' : ''}`
    );
    return updated;
  }

  updateRecordsStatus(ids: string[], status: RecordStatus): DataRecord[] {
    const records = this.getRecords();
    const updated = records.map((r) =>
      ids.includes(r.id) ? { ...r, status, updatedAt: new Date().toISOString() } : r
    );
    this.setRecords(updated);
    this.addLog(
      'Current User',
      `Status update (${status})`,
      `Updated ${ids.length} item(s)`
    );
    return updated;
  }

  getUsers(): User[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.USERS);
      if (!data) {
        this.setUsers(INITIAL_USERS);
        return INITIAL_USERS;
      }
      const users = JSON.parse(data) as User[];
      const actualUsers = users.filter((user) => user.id !== 'usr_admin_01' && user.email !== 'alex.morgan@enterprise.io');
      if (actualUsers.length !== users.length) this.setUsers(actualUsers);
      return actualUsers;
    } catch {
      return INITIAL_USERS;
    }
  }

  setUsers(users: User[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    } catch (e) {
      console.error('Failed to save users', e);
    }
  }

  saveUser(user: User): User[] {
    const users = this.getUsers();
    const index = users.findIndex((u) => u.id === user.id);
    let updatedUsers: User[];
    if (index >= 0) {
      updatedUsers = [...users];
      updatedUsers[index] = user;
    } else {
      updatedUsers = [user, ...users];
    }
    this.setUsers(updatedUsers);
    return updatedUsers;
  }

  deleteUser(id: string): User[] {
    const users = this.getUsers().filter((u) => u.id !== id);
    this.setUsers(users);
    return users;
  }

  getLogs(): ActivityLog[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.LOGS);
      if (!data) return INITIAL_LOGS;
      const logs = JSON.parse(data) as ActivityLog[];
      const actualLogs = logs.filter(
        (log) =>
          !(
            log.id === 'log_01' &&
            log.action === 'Workspace Initialized' &&
            log.target === 'Production Ready'
          ),
      );
      if (actualLogs.length !== logs.length) this.setLogs(actualLogs);
      return actualLogs;
    } catch {
      return INITIAL_LOGS;
    }
  }

  setLogs(logs: ActivityLog[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(logs.slice(0, 100)));
    } catch (e) {
      console.error('Failed to save logs', e);
    }
  }

  addLog(userOrLog: string | Omit<ActivityLog, 'id' | 'timestamp'>, action?: string, target?: string): void {
    let newLog: ActivityLog;
    if (typeof userOrLog === 'string') {
      newLog = {
        id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        user: userOrLog,
        userEmail: '',
        action: action || 'Action',
        target: target || '',
        timestamp: new Date().toISOString(),
        type: 'update',
      };
    } else {
      newLog = {
        ...userOrLog,
        id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
    }
    const logs = [newLog, ...this.getLogs()];
    this.setLogs(logs);
  }

  getSettings(): SystemSettings {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!data) {
        this.setSettings(INITIAL_SETTINGS);
        return INITIAL_SETTINGS;
      }
      return JSON.parse(data);
    } catch {
      return INITIAL_SETTINGS;
    }
  }

  setSettings(settings: SystemSettings): void {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to save settings', e);
    }
  }

  resetAll(): void {
    localStorage.removeItem(STORAGE_KEYS.RECORDS);
    localStorage.removeItem(STORAGE_KEYS.USERS);
    localStorage.removeItem(STORAGE_KEYS.LOGS);
    localStorage.removeItem(STORAGE_KEYS.SETTINGS);
  }
}

export const storage = new StorageService();
