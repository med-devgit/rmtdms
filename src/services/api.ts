import { ContactBatch, DataRecord, User, UserRole } from '../types';

const API_URL = import.meta.env.VITE_API_URL || '';
const TOKEN_KEY = 'dms_auth_token_v1';
const getAuthToken = () => sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
const clearAuthToken = () => {
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
};

const request = async (path: string, init?: RequestInit) => {
  const token = getAuthToken();
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init?.headers || {}) },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 && path !== '/api/auth/login') {
      clearAuthToken();
      window.dispatchEvent(new Event('dms:auth-expired'));
    }
    if (response.status === 403 && body.error === 'A password change is required before accessing the system.') {
      window.dispatchEvent(new Event('dms:password-change-required'));
    }
    throw new Error(body.error || `API request failed: ${response.status}`);
  }

  if (response.status === 204) return undefined;
  const responseText = await response.text();
  return responseText ? JSON.parse(responseText) : undefined;
};

export const api = {
  async registerAccount(account: { name: string; username: string; password: string; department?: string; role: UserRole; createdByRole: UserRole }): Promise<{ user: User }> {
    return request('/api/auth/register', { method: 'POST', body: JSON.stringify(account) });
  },

  async loginAccount(username: string, password: string): Promise<{ user: User; token: string }> {
    return request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
  },

  hasAuthToken() { return Boolean(getAuthToken()); },
  setAuthToken(token: string, remember = false) {
    clearAuthToken();
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  },
  clearAuthToken,

  async getSession(): Promise<{ user: User }> {
    return request('/api/auth/session');
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const result = await request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ userId, currentPassword, newPassword }),
    }) as { changed?: boolean; token?: string } | undefined;
    if (result?.token) {
      const remember = Boolean(localStorage.getItem(TOKEN_KEY));
      clearAuthToken();
      (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, result.token);
    }
  },

  async getUsers(): Promise<User[]> {
    return request('/api/users');
  },

  async resetUserPassword(userId: string, temporaryPassword: string): Promise<void> {
    await request(`/api/users/${encodeURIComponent(userId)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ temporaryPassword }),
    });
  },

  async getRecords(): Promise<DataRecord[]> {
    return request('/api/records');
  },

  async importRecords(records: DataRecord[]): Promise<void> {
    const CHUNK_SIZE = 500;
    for (let offset = 0; offset < records.length; offset += CHUNK_SIZE) {
      const chunk = records.slice(offset, offset + CHUNK_SIZE);
      await request('/api/records/import', {
        method: 'POST',
        body: JSON.stringify({ records: chunk }),
      });
    }
  },

  async getBatches(): Promise<ContactBatch[]> {
    return request('/api/batches');
  },

  async getMoodleCourses(): Promise<Array<{ id: number; fullname: string }>> {
    return request('/api/moodle/courses');
  },

  async getMoodleOnlineUsers(): Promise<{ count: number; last7DaysCount: number; onlineWindowMinutes: number; approximate: boolean }> {
    return request('/api/moodle/online-users');
  },

  async getMoodleEnrollmentStatus(emails: string[]): Promise<{ enrolledEmails: string[] }> {
    return request('/api/moodle/enrollment-status', {
      method: 'POST',
      body: JSON.stringify({ emails }),
    });
  },

  async getMoodleScormCompletions(courseId: number, quizName: string, emails: string[]): Promise<{ courseId: number; courseModuleId: number; completions: Array<{ userId: number; email: string; state: number; timeCompleted: number }> }> {
    return request('/api/moodle/scorm-completions', {
      method: 'POST',
      body: JSON.stringify({ courseId, quizName, emails }),
    });
  },

  async getMoodleGrades(courseId: number): Promise<Array<{ id: string; name: string; email: string; courseName: string; gradeItem: string; grade: string; minimum: number; maximum: number; gradeDateSubmitted: number; gradeDateGraded: number }>> {
    return request(`/api/moodle/grades?courseId=${courseId}`);
  },

  async getMoodleScormInteractions(courseId: number, scormId?: number, quizName?: string, emails?: string[]): Promise<{ courseId: number; scormId: number; scorms: unknown[]; scoes: unknown[]; interactions: Array<Record<string, unknown>> }> {
    return request('/api/moodle/scorm-interactions', {
      method: 'POST',
      body: JSON.stringify({ courseId, scormId, quizName, emails }),
    });
  },

  async saveBatch(batch: ContactBatch): Promise<void> {
    await request(`/api/batches/${encodeURIComponent(batch.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ batch }),
    });
  },

  async saveBatches(batches: ContactBatch[]): Promise<void> {
    await request('/api/batches', {
      method: 'PUT',
      body: JSON.stringify({ batches }),
    });
  },

  async deleteContactBatch(id: string): Promise<void> {
    await request(`/api/batches/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async getScoreBatches(): Promise<unknown[]> {
    return request('/api/score-batches');
  },

  async saveScoreBatch(batch: unknown): Promise<void> {
    await request('/api/score-batches', {
      method: 'POST',
      body: JSON.stringify({ batch }),
    });
  },

  async deleteScoreBatch(id: string): Promise<void> {
    await request(`/api/score-batches/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async getStatisticsBatches(): Promise<unknown[]> {
    return request('/api/statistics-batches');
  },

  async saveStatisticsBatch(batch: unknown): Promise<void> {
    await request('/api/statistics-batches', {
      method: 'POST',
      body: JSON.stringify({ batch }),
    });
  },

  async deleteStatisticsBatch(id: string): Promise<void> {
    await request(`/api/statistics-batches/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async getQuizBatches(): Promise<unknown[]> {
    return request('/api/quiz-batches');
  },

  async saveQuizBatch(batch: unknown): Promise<unknown> {
    return request('/api/quiz-batches', {
      method: 'POST',
      body: JSON.stringify({ batch }),
    });
  },

  async deleteQuizBatch(id: string): Promise<void> {
    await request(`/api/quiz-batches/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
