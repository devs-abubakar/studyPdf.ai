import { NextResponse } from "next/server"
import { createClient } from "@/app/lib/supabase/server"
import { generatePdfBufferAndUpload } from "@/app/lib/pdf/generate-pdf"
import { checkRateLimit } from "@/app/lib/utils/rate-limit"

export async function POST(req) {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const rateLimit = checkRateLimit({
    key: `pdf:${user.id}`,
    limit: 5,
    windowMs: 60_000,
  })

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many PDF generation requests. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.ceil(rateLimit.retryAfterMs / 1000)),
        },
      }
    )
  }

  let jsonBody
  try {
    jsonBody = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  try {
    const result = await generatePdfBufferAndUpload({
      input: jsonBody,
      supabase,
      userId: user.id,
    })

    return NextResponse.json(result, { status: 200 })
  } catch (e) {
    if (e?.name === "ZodError") {
      return NextResponse.json(
        { error: "Data structure not valid", issues: e.issues },
        { status: 400 }
      )
    }

    console.error("Internal PDF Compiler Route Crash:", e?.message || e)
    return NextResponse.json(
      { error: "Compilation pipeline failed" },
      { status: 500 }
    )
  }
}
