export function createAuthStorage(rememberKey) {
  return {
    async getItem(key) {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    },
    async setItem(key, value) {
      const target = localStorage.getItem(rememberKey) === 'false' ? sessionStorage : localStorage;
      const other = target === localStorage ? sessionStorage : localStorage;
      target.setItem(key, value);
      other.removeItem(key);
    },
    async removeItem(key) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
  };
}

export function createSupabaseClient(config, authStorage, supabaseApi = globalThis.supabase) {
  return typeof supabaseApi?.createClient === 'function' && config.url && config.anonKey
    ? supabaseApi.createClient(config.url, config.anonKey, { auth: { storage: authStorage } })
    : null;
}

export function isRemoteVersionNewer(updatedAt, baseline) {
  const remoteTime = Date.parse(updatedAt);
  const baselineTime = Date.parse(baseline);
  return Number.isFinite(remoteTime)
    && (!Number.isFinite(baselineTime) || remoteTime > baselineTime);
}
