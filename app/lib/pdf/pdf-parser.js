import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf"

export async function parsePdf(file) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Invalid file input")
  }

  const bytes = await file.arrayBuffer()
  const buffer = Buffer.from(bytes)

  if (buffer.length === 0) {
    throw new Error("PDF file is empty")
  }

  if (buffer.length < 5 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("File is not a valid PDF")
  }

  const blob = new Blob([buffer], { type: "application/pdf" })
  const loader = new PDFLoader(blob)
  return await loader.load()
}
