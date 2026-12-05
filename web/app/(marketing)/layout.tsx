import { SiteHeader } from '@/components/site-header';

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-svh">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,oklch(0.45_0.16_260_/_0.22),transparent_58%)]" />
      <SiteHeader />
      <div className="relative mx-auto w-full max-w-6xl px-4 py-10 md:py-16">{children}</div>
    </div>
  );
}
