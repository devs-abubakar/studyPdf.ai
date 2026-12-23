const DEFAULT_TTL_MS = 60_000;
const MAX_ENTRIES = 2000;
// Use globalThis so separate Next.js route module instances (/api/files, /api/chat/[id])
// always share and invalidate the exact same cache map.
const cache = (globalThis.__studyPdfSessionMetaCache ??= new Map());

function pruneIfNeeded(now) {
  if (cache.size < MAX_ENTRIES) return;
  for (const [key, entry] of cache.entries()) {
    if (entry.expiresAt <= now) {
      cache.delete(key);
    }
  }
  if (cache.size >= MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
}

export function getCachedSessionMeta(sessionId) {
  const entry = cache.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(sessionId);
    return null;
  }
  return entry;
}

export function setCachedSessionMeta(
  sessionId,
  { userId, hasFiles, fileNames = [], persisted }
) {
  if (!sessionId || !userId) return;
  const now = Date.now();
  pruneIfNeeded(now);
  cache.set(sessionId, {
    userId,
    hasFiles: Boolean(hasFiles),
    fileNames: Array.isArray(fileNames) ? fileNames.filter(Boolean) : [],
    persisted: Boolean(persisted),
    expiresAt: now + DEFAULT_TTL_MS,
  });
}

export function invalidateSessionMeta(sessionId) {
  if (!sessionId) return;
  cache.delete(sessionId);
}
