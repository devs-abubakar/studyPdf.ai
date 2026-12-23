import Link from "next/link"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Home } from "lucide-react"

export default function Page() {
  return (
    <div className="w-full min-h-screen bg-background">
      <nav className="p-2 flex justify-between items-center">
        <Button size="icon-lg" variant="ghost" asChild>
          <Link href="/" aria-label="Home">
            <Home />
          </Link>
        </Button>
        <Tabs defaultValue="feat">
          <TabsList>
            <TabsTrigger value="feat">Features</TabsTrigger>
            <TabsTrigger value="team">Team</TabsTrigger>
            <TabsTrigger value="pricing">Pricing</TabsTrigger>
            <TabsTrigger value="join">Join</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button asChild>
          <Link href="/sign-up">Get Started</Link>
        </Button>
      </nav>
    </div>
  )
}
