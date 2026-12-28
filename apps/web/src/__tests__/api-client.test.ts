import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, SESSION_EXPIRED_EVENT } from '../lib/api';

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('API client', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    document.cookie = 'csrf_token=test-csrf; path=/';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('unwraps the success envelope and sends cookies', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { success: true, data: { ok: 1 } }));
    const res = await api.get<{ ok: number }>('/dashboard/summary', { range: '7d' });
    expect(res.data).toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/dashboard/summary?range=7d');
    expect(init.credentials).toBe('include');
  });

  it('echoes the CSRF cookie in a header on state-changing requests only', async () => {
    fetchMock.mockImplementation(async () => json(200, { success: true, data: {} }));
    await api.get('/auth/me');
    await api.post('/users', { a: 1 });
    expect(fetchMock.mock.calls[0]![1].headers['X-CSRF-Token']).toBeUndefined();
    expect(fetchMock.mock.calls[1]![1].headers['X-CSRF-Token']).toBe('test-csrf');
  });

  it('on 401 it refreshes the session once and retries the original request', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'expired' } }))
      .mockResolvedValueOnce(json(200, { success: true, data: { accessTokenExpiresIn: 900 } })) // refresh
      .mockResolvedValueOnce(json(200, { success: true, data: { id: 'me' } }));
    const res = await api.get<{ id: string }>('/auth/me');
    expect(res.data.id).toBe('me');
    expect(fetchMock.mock.calls[1]![0]).toBe('/api/v1/auth/refresh');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('when the refresh also fails, the caller gets 401 and the app is told the session ended', async () => {
    const expired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    fetchMock.mockImplementation(async () =>
      json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'expired' } }),
    );
    await expect(api.get('/profile')).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(expired).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  });

  it('maps server error details into ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      json(400, {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: [{ path: 'email', message: 'bad' }],
          requestId: 'abc',
        },
      }),
    );
    const err = await api.post('/auth/login', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).details).toEqual([{ path: 'email', message: 'bad' }]);
    expect((err as ApiError).requestId).toBe('abc');
  });

  it('reports network failures as a friendly NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(api.get('/auth/me')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
