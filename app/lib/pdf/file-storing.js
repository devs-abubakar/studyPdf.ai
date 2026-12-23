const MAX_PDF_SIZE_BYTES = 15 * 1024 * 1024
const STORAGE_BUCKET = "studyPdfFiles"

async function validatePdfFile(file) {
  if (!file || typeof file.arrayBuffer !== "function" || typeof file.size !== "number") {
    throw new Error("Invalid file")
  }

  if (file.size <= 0) {
    throw new Error("File is empty")
  }

  if (file.size > MAX_PDF_SIZE_BYTES) {
    throw new Error("File exceeds maximum size of 15 MB")
  }

  const fileName = typeof file.name === "string" ? file.name.toLowerCase() : ""
  const isPdfMime = file.type === "application/pdf"
  const isPdfExt = fileName.endsWith(".pdf")

  if (!isPdfMime && !isPdfExt) {
    throw new Error("Only PDF files are supported")
  }

  const headerBytes = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  const header = Buffer.from(headerBytes).toString("ascii")
  if (header !== "%PDF-") {
    throw new Error("Invalid PDF file header")
  }
}

async function uploadFileDetails({
  supabase,
  fileId,
  userId,
  storageDataPath,
  fileName,
}) {
  const { data, error } = await supabase
    .from("files")
    .insert({
      id: fileId,
      user_id: userId,
      file_url: storageDataPath,
      file_name: fileName,
    })
    .select()
    .single()

  if (error) throw error

  return data
}

async function uploadSessionFileDetails({ supabase, sessionId, fileId }) {
  const { data, error } = await supabase
    .from("session_files")
    .insert({
      file_id: fileId,
      session_id: sessionId,
    })
    .select()
    .single()

  if (error) throw error

  return data
}

export async function storeFile({ file, userId, fileId, sessionId, supabase }) {
  await validatePdfFile(file)

  const filepath = `${userId}/${fileId}.pdf`
  let uploadedPath = null
  let insertedFileId = null

  try {
    const { data: storageData, error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filepath, file, {
        contentType: "application/pdf",
        upsert: false,
      })

    if (storageError) {
      console.error("Storage upload failed:", storageError.message)
      throw new Error("Upload Failed")
    }

    uploadedPath = storageData.path

    const fileData = await uploadFileDetails({
      supabase,
      fileId,
      userId,
      storageDataPath: storageData.path,
      fileName: file.name,
    })

    insertedFileId = fileData.id

    await uploadSessionFileDetails({
      supabase,
      sessionId,
      fileId,
    })

    return { success: true, file: fileData, message: fileData }
  } catch (e) {
    console.error("File storing failed:", e?.message || e)

    if (insertedFileId) {
      const { error: fileRollbackError } = await supabase
        .from("files")
        .delete()
        .eq("id", insertedFileId)
        .eq("user_id", userId)

      if (fileRollbackError) {
        console.error(
          "Rollback failed for files row:",
          fileRollbackError.message
        )
      }
    }

    if (uploadedPath) {
      const { error: storageRollbackError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([uploadedPath])

      if (storageRollbackError) {
        console.error(
          "Rollback failed for storage object:",
          storageRollbackError.message
        )
      }
    }

    return { success: false, error: "Failed to save file" }
  }
}
