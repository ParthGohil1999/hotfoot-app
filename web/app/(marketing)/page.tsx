import Link from 'next/link';
import { ClockIcon, GitBranchIcon, SmartphoneIcon, ArrowRightIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const FEATURES = [
  {
    icon: GitBranchIcon,
    title: 'Agent flows',
    body: 'Visual pipelines — scrape, search, LLM — that show up as one skill in chat on your phone.',
  },
  {
    icon: SmartphoneIcon,
    title: 'Runs on-device',
    body: 'Build in the browser. Execution stays on the phone, with the same Firebase account.',
  },
  {
    icon: ClockIcon,
    title: 'Scheduled jobs',
    body: 'Cron prompts with local reminders. Sync a flow, then let the phone run it on a schedule.',
  },
];

export default function LandingPage() {
  return (
    <div className="space-y-20">
      <section className="mx-auto max-w-3xl text-center">
        <Badge variant="secondary" className="mb-5">
          Same account as the mobile app
        </Badge>
        <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-6xl">
          Private AI. Flows that sync to your phone.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-muted-foreground text-pretty">
          Design agent workflows in the browser. Pull to sync on the device — they run locally, not in our cloud.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/signup" className={cn(buttonVariants({ size: 'lg' }), 'h-10 px-4')}>
            Get started
            <ArrowRightIcon />
          </Link>
          <Link href="/login" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-10 px-4')}>
            Log in
          </Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {FEATURES.map((f) => (
          <Card key={f.title}>
            <CardHeader>
              <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <f.icon className="size-4" />
              </div>
              <CardTitle>{f.title}</CardTitle>
              <CardDescription>{f.body}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>How sync works</CardTitle>
          <CardDescription>Three steps from canvas to on-device run.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-3">
          {[
            { n: '01', t: 'Sign in', d: 'Use the same Google account as the Wingman app.' },
            { n: '02', t: 'Build a flow', d: 'Drop blocks on the canvas — HTTP, scrape, search, LLM.' },
            { n: '03', t: 'Pull on phone', d: 'Open Flows and sync. The model can call it as a skill.' },
          ].map((s) => (
            <div key={s.n} className="space-y-1">
              <p className="text-xs font-medium tracking-widest text-primary">{s.n}</p>
              <p className="font-medium">{s.t}</p>
              <p className="text-sm text-muted-foreground">{s.d}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
