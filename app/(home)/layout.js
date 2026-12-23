export default function LandingPageLayout({ children }) {
  return (
    <div className="min-h-dvh w-full">
      <section className="landing-page-content">{children}</section>
    </div>
  )
}
