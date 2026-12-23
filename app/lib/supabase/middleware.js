import { createServerClient } from "@supabase/ssr"
import { NextResponse } from "next/server"

const protectedRoutes = ["/chat"]
const authRoutes = ["/sign-up", "/log-in"]

export async function updateSession(request) {
  const path = request.nextUrl.pathname
  const isProtected = protectedRoutes.some((route) => path.startsWith(route))
  const isAuth = authRoutes.some((route) => path.startsWith(route))

  let response = NextResponse.next({ request })

  // Prefer NEXT_PUBLIC_SUPABASE_ANON_KEY; keep NEXT_PUBLIC_SUPABASE_PRIVATE_KEY as a temporary fallback for existing .env setups.
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PRIVATE_KEY

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value)
        })
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })
      },
    },
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user && isProtected) {
    return NextResponse.redirect(new URL("/log-in", request.url))
  }
  if (user && isAuth) {
    return NextResponse.redirect(new URL("/chat", request.url))
  }

  return response
}
