import path from "node:path"
import React from "react"
import { renderToBuffer } from "@react-pdf/renderer"
import { PdfSchema } from "@/app/lib/pdf/pdf-schema"
import { PdfTemplate } from "@/app/component/pdf/PdfTemplate"

const STORAGE_BUCKET = "studyPdfFiles"
const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7

function sanitizePdfFilename(filename) {
  const baseName = path.basename(filename)
  const stripped = baseName.replace(/\.pdf$/i, "")
  const safeBase = stripped
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.{2,}/g, "_")
    .replace(/^[._-]+/, "")
    .slice(0, 96)

  const finalBase = safeBase || "study_guide"
  return `${finalBase}.pdf`
}

export async function generatePdfBufferAndUpload({
  input,
  supabase,
  userId,
}) {
  if (typeof window !== "undefined") {
    throw new Error("generatePdfBufferAndUpload is server-only")
  }

  if (!supabase) {
    throw new Error("Authenticated Supabase client is required")
  }
  if (!userId) {
    throw new Error("Authenticated userId is required")
  }

  const parsed = PdfSchema.parse(input)
  const safeFilename = sanitizePdfFilename(parsed.filename)

  const buffer = await renderToBuffer(
    React.createElement(PdfTemplate, { data: parsed })
  )

  const storagePath = `${userId}/generated_${Date.now()}_${safeFilename}`

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, buffer, {
      contentType: "application/pdf",
      upsert: false,
    })

  if (uploadError) {
    console.error("PDF storage upload failed:", uploadError.message)
    throw new Error("Failed to upload generated PDF")
  }

  const { data: signedData, error: signedError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS)

  if (signedError || !signedData?.signedUrl) {
    console.error(
      "Failed to create signed URL for generated PDF:",
      signedError?.message
    )
    await supabase.storage
      .from(STORAGE_BUCKET)
      .remove([storagePath])
      .catch(() => {})
    throw new Error("Failed to create download link for generated PDF")
  }

  return {
    success: true,
    pdfData: {
      ...parsed,
      filename: safeFilename,
      storagePath,
      downloadUrl: signedData.signedUrl,
    },
  }
}
