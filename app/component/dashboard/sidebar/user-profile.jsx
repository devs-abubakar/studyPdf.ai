"use client"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useAuth } from "@/hooks/useAuth"
import { useChatStore } from "@/store/chat-store"
import { useEffect } from "react"

function getInitials(name, email) {
  if (name) {
    const parts = name.trim().split(" ").filter(Boolean)
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase()
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase()
    }
  }
  if (email) return email.slice(0, 2).toUpperCase()
  return "?"
}

export function UserProfile({ collapsed }) {
  const { user, loading } = useAuth()
  const setUser = useChatStore((state) => state.setUsername)

  const name = user?.user_metadata?.name ?? ""
  const email = user?.email ?? ""
  const avatarUrl = user?.user_metadata?.avatar_url

  useEffect(() => {
    setUser(name)
  }, [setUser, name])

  const avatar = (
    <Avatar>
      <AvatarImage src={avatarUrl} alt={name || email || "User avatar"} />
      <AvatarFallback className="bg-primary text-sm font-medium text-background">
        {loading ? "..." : getInitials(name, email)}
      </AvatarFallback>
    </Avatar>
  )

  return (
    <div
      className={`flex items-center rounded-xl ${
        collapsed ? "justify-center p-2" : "w-auto gap-3 border p-3"
      }`}
    >
      {avatar}
      {!collapsed && (
        <div className="flex min-w-0 flex-col">
          {name && (
            <span className="truncate text-sm font-semibold">{name}</span>
          )}
          {email && (
            <span className="truncate text-xs text-muted-foreground">{email}</span>
          )}
        </div>
      )}
    </div>
  )
}