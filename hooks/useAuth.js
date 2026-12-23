import { supabase } from "@/app/lib/supabase/client"
import { useEffect, useState } from "react"

export function useAuth() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function getUser() {
      try {
        const { data, error } = await supabase.auth.getUser()
        if (cancelled) return
        if (error) {
          setUser(null)
        } else {
          setUser(data?.user ?? null)
        }
      } catch {
        if (!cancelled) setUser(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    getUser()

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (cancelled) return
        setUser(session?.user ?? null)
        setLoading(false)
      }
    )

    return () => {
      cancelled = true
      authListener?.subscription?.unsubscribe()
    }
  }, [])

  return { user, loading }
}