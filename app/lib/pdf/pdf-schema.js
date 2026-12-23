import { z } from "zod"

const SAFE_PDF_FILENAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.pdf$/i

export const PdfSchema = z.object({
  filename: z
    .string()
    .trim()
    .min(5, "Filename is too short")
    .max(100, "Filename must be at most 100 characters")
    .regex(
      SAFE_PDF_FILENAME_REGEX,
      "Filename must use safe characters and end in .pdf"
    )
    .refine((value) => !value.includes(".."), {
      message: "Filename must not contain path traversal sequences",
    })
    .describe("Name of the file, must end in .pdf (e.g., cell_biology_notes.pdf)"),
  title: z
    .string()
    .trim()
    .min(1, "Title is required")
    .max(200, "Title must be at most 200 characters")
    .describe("The primary heading at the top of the document"),
  modules: z
    .array(
      z.object({
        subHeading: z
          .string()
          .trim()
          .min(1, "Subheading is required")
          .max(200, "Subheading must be at most 200 characters")
          .describe("The specific concept or term name"),
        keyPoints: z
          .array(
            z
              .string()
              .trim()
              .min(1)
              .max(500, "Each key point must be at most 500 characters")
              .describe("Bullet points breaking down the details")
          )
          .min(1, "At least one key point is required")
          .max(25, "At most 25 key points are allowed per module"),
        importantNotes: z
          .array(
            z
              .string()
              .trim()
              .min(1)
              .max(500, "Each note must be at most 500 characters")
          )
          .max(15, "At most 15 important notes are allowed per module")
          .optional()
          .describe("Crucial callouts, equations, or warning boxes"),
      })
    )
    .min(1, "At least one module is required")
    .max(30, "At most 30 modules are allowed"),
})
