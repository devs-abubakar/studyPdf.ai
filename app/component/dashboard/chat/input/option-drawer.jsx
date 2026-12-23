"use client"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Plus, ImageIcon, FileText } from "lucide-react"

export function UploadDropdown({ onSelect }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="secondary"
          aria-label="Add attachment"
          className="size-10 rounded-full"
        >
          <Plus className="size-5" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="start"
        className="w-56 rounded-2xl border border-border"
      >
        <DropdownMenuItem
          onClick={() => onSelect("pdf")}
          className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2"
        >
          <FileText className="h-4 w-4 text-muted-foreground" />
          Upload PDF
        </DropdownMenuItem>

        <DropdownMenuItem
          disabled
          className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 opacity-60"
        >
          <span className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-muted-foreground" />
            Upload Image
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Coming soon
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}