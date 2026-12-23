import { redirect } from "next/navigation"
import { createClient } from "@/app/lib/supabase/server"
import { SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/app/component/dashboard/sidebar/app-sidebar"
import { DashboardShell } from "@/app/component/dashboard/shell/dashboard-shell"

export default async function DashboardLayout({ children }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/log-in")
  }

  return (
    <SidebarProvider defaultOpen>
      <div className="flex h-screen w-full overflow-hidden">
        <AppSidebar />
        <DashboardShell>{children}</DashboardShell>
      </div>
    </SidebarProvider>
  )
}
