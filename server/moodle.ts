export interface MoodleConfig {
  baseUrl: string;
  token: string;
}

export class MoodleApiError extends Error {
  constructor(
    message: string,
    public readonly code: 'configuration' | 'timeout' | 'http' | 'permission' | 'response',
  ) {
    super(message);
    this.name = 'MoodleApiError';
  }
}

export const getMoodleConfig = (): MoodleConfig | null => {
  const baseUrl = process.env.MOODLE_BASE_URL?.replace(/\/$/, '');
  const token = process.env.MOODLE_TOKEN;
  if (!baseUrl || !token) return null;
  try {
    const url = new URL(baseUrl);
    const allowsLocalHttp = process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !allowsLocalHttp) return null;
    return { baseUrl: url.origin + url.pathname.replace(/\/$/, ''), token };
  } catch {
    return null;
  }
};

export const callMoodle = async <T>(functionName: string, parameters: Record<string, string> = {}): Promise<T> => {
  const config = getMoodleConfig();
  if (!config) {
    throw new MoodleApiError('Moodle is not configured.', 'configuration');
  }

  const body = new URLSearchParams({
    wstoken: config.token,
    wsfunction: functionName,
    moodlewsrestformat: 'json',
    ...parameters,
  });
  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/webservice/rest/server.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      throw new MoodleApiError('Moodle did not respond in time.', 'timeout');
    }
    throw new MoodleApiError('Moodle could not be reached.', 'http');
  }

  if (!response.ok) {
    throw new MoodleApiError(`Moodle returned HTTP ${response.status}.`, 'http');
  }

  let result: T & { exception?: string; errorcode?: string; message?: string };
  try {
    result = await response.json() as T & { exception?: string; errorcode?: string; message?: string };
  } catch {
    throw new MoodleApiError('Moodle returned an invalid response.', 'response');
  }
  if (result.exception || result.errorcode) {
    const permissionCodes = new Set(['accessexception', 'accessdenied', 'invalidtoken', 'servicenotavailable', 'webservicefunctionnotallowed']);
    const code = String(result.errorcode || '').toLowerCase();
    throw new MoodleApiError(
      `Moodle request failed (${code || 'remote_error'}).`,
      permissionCodes.has(code) ? 'permission' : 'response',
    );
  }
  return result;
};