import { createBrowserClient } from "@supabase/ssr"

// Prefer NEXT_PUBLIC_SUPABASE_ANON_KEY; keep NEXT_PUBLIC_SUPABASE_PRIVATE_KEY as a temporary fallback for existing .env setups.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PRIVATE_KEY

export const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey)
