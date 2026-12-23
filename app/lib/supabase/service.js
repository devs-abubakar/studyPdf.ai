import { createClient } from "@supabase/supabase-js"

export function createServiceClient() {
  if (typeof window !== "undefined") {
    throw new Error("createServiceClient is server-only")
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_KEY

  if (!supabaseUrl) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL environment variable")
  }
  if (!serviceKey) {
    throw new Error("Missing SUPABASE_SERVICE_KEY environment variable")
  }

  return createClient(supabaseUrl, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}
