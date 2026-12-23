const JWKS_TTL_MS = 10 * 60 * 1000;

let cachedJwks = null;
let cachedAt = 0;
let inflightPromise = null;

/**
 * Module-level JWKS cache for Supabase asymmetric JWT verification.
 * @supabase/auth-js caches JWKS only per client instance (`this.jwks`), so creating
 * a new createServerClient() per request otherwise refetches /.well-known/jwks.json
 * on every single API call (~500ms).
 */
export async function getCachedSupabaseJwks() {
  const now = Date.now();
  if (cachedJwks && now - cachedAt < JWKS_TTL_MS) {
    return cachedJwks;
  }

  if (inflightPromise) {
    return inflightPromise;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return undefined;

  inflightPromise = fetch(`${supabaseUrl}/auth/v1/.well-known/jwks.json`, {
    signal: AbortSignal.timeout(3000),
    cache: "no-store",
  })
    .then(async (res) => {
      if (!res.ok) return undefined;
      const data = await res.json();
      if (!Array.isArray(data?.keys) || data.keys.length === 0) {
        return undefined;
      }
      cachedJwks = data;
      cachedAt = Date.now();
      return cachedJwks;
    })
    .catch(() => undefined)
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}
