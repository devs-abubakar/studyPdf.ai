"use client"

import { Spinner } from '@/components/ui/spinner'
import { AlertCircle, CheckCircle2, FileText, X } from 'lucide-react'
import React from 'react'

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const FilePill = ({ fileName, fileSize, onClick, isReady, uploadingFile, error }) => {
  const sizeLabel = formatFileSize(fileSize)

  return (
    <div className="relative m-2 inline-block">
      <button
        type="button"
        onClick={onClick}
        className="absolute -right-2 -top-2 z-10 flex min-h-6 min-w-6 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-sm transition-colors hover:bg-accent"
        aria-label={`Remove ${fileName || 'file'}`}
      >
        <X className="size-3.5" />
      </button>

      <div
        className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 pr-4 text-xs transition-colors ${
          error
            ? 'border-destructive/50 bg-destructive/10'
            : isReady
              ? 'border-emerald-500/40 bg-emerald-500/10'
              : 'border-border bg-accent/60'
        }`}
      >
        {/* PDF preview thumbnail badge */}
        <div className="flex h-11 w-9 shrink-0 flex-col items-center justify-center rounded-md border border-red-500/30 bg-red-500/15 text-red-600 dark:text-red-400">
          <FileText className="size-4" aria-hidden="true" />
          <span className="mt-0.5 text-[8px] font-bold tracking-wider uppercase leading-none">
            PDF
          </span>
        </div>

        <div className="flex min-w-0 max-w-44 flex-col gap-0.5">
          <span
            className="truncate font-medium text-foreground"
            title={fileName}
          >
            {fileName || 'Document.pdf'}
          </span>

          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            {uploadingFile ? (
              <span className="inline-flex items-center gap-1">
                <Spinner className="size-3" />
                Processing...
              </span>
            ) : error ? (
              <span className="inline-flex items-center gap-1 font-medium text-destructive">
                <AlertCircle className="size-3" />
                Failed
              </span>
            ) : isReady ? (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="size-3" />
                Ready
              </span>
            ) : (
              <span>PDF Document</span>
            )}
            {sizeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>{sizeLabel}</span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default FilePill
