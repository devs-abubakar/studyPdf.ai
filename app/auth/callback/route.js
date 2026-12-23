import { createClient } from "@/app/lib/supabase/server"
import { NextResponse } from "next/server"

function getSafeNextPath(nextParam) {
  if (
    typeof nextParam === "string" &&
    nextParam.startsWith("/") &&
    !nextParam.startsWith("//") &&
    !nextParam.startsWith("/\\")
  ) {
    return nextParam
  }
  return "/chat"
}

export async function GET(request) {
  const supabase = await createClient()
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get("code")
  const nextPath = getSafeNextPath(requestUrl.searchParams.get("next"))

  if (!code) {
    return NextResponse.redirect(
      new URL("/log-in?error=auth_callback_failed", request.url)
    )
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    console.error("Auth callback exchange failed:", error.message)
    return NextResponse.redirect(
      new URL("/log-in?error=auth_callback_failed", request.url)
    )
  }

  return NextResponse.redirect(new URL(nextPath, request.url))
}
