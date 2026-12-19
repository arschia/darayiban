// Best-effort in-memory sliding-window rate limiter and failed-login lockout.
// Note: in serverless deployments, counters are scoped per Node worker instance.

export const RATE_WINDOW_MS = 60 * 1000;
export const MAX_REQUESTS_PER_WINDOW = 30;
export const LOGIN_LOCKOUT_WINDOW_MS = 60 * 60 * 1000;
export const MAX_FAILED_LOGINS_PER_HOUR = 3;

export type RateLimitStore = {
  requests: Map<string, number[]>;
  failedLogins: Map<string, number[]>;
};

export function createRateLimitStore(): RateLimitStore {
  return {
    requests: new Map(),
    failedLogins: new Map(),
  };
}

export const sharedRateLimitStore = createRateLimitStore();

function prune(timestamps: number[], windowMs: number, now: number): number[] {
  const cutoff = now - windowMs;
  return timestamps.filter((ts) => ts > cutoff);
}

export function checkRateLimit(
  store: RateLimitStore,
  keys: string[],
  now = Date.now(),
): boolean {
  for (const key of keys) {
    const recent = prune(store.requests.get(key) ?? [], RATE_WINDOW_MS, now);
    if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
      store.requests.set(key, recent);
      return false;
    }
    recent.push(now);
    store.requests.set(key, recent);
  }
  return true;
}

export function isLoginLockedOut(
  store: RateLimitStore,
  keys: string[],
  now = Date.now(),
): boolean {
  for (const key of keys) {
    const recent = prune(store.failedLogins.get(key) ?? [], LOGIN_LOCKOUT_WINDOW_MS, now);
    store.failedLogins.set(key, recent);
    if (recent.length >= MAX_FAILED_LOGINS_PER_HOUR) return true;
  }
  return false;
}

export function recordLoginFailure(
  store: RateLimitStore,
  keys: string[],
  now = Date.now(),
): void {
  for (const key of keys) {
    const recent = prune(store.failedLogins.get(key) ?? [], LOGIN_LOCKOUT_WINDOW_MS, now);
    recent.push(now);
    store.failedLogins.set(key, recent);
  }
}

export function clearLoginFailures(store: RateLimitStore, keys: string[]): void {
  for (const key of keys) {
    store.failedLogins.delete(key);
  }
}
