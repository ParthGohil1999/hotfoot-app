'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRightIcon, PlusIcon, SmartphoneIcon } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { listFlows, type FlowDefinition } from '@/lib/firebase';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export default function HomePage() {
  const { user } = useAuth();
  const [flows, setFlows] = useState<FlowDefinition[] | null>(null);

  useEffect(() => {
    if (!user) return;
    void listFlows(user).then(setFlows);
  }, [user]);

  const first = user?.displayName?.split(' ')[0];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-6 py-8">
      <div>
        <p className="text-sm text-muted-foreground">Dashboard</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {first ? `Welcome back, ${first}` : 'Welcome back'}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Build flows here, then pull to sync on the phone.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Workflows</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {flows ? flows.length : <Skeleton className="h-9 w-12" />}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Enabled</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {flows ? flows.filter((f) => f.enabled).length : <Skeleton className="h-9 w-12" />}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Account</CardDescription>
            <CardTitle className="truncate text-base">{user?.email ?? '—'}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader className="border-b">
            <CardTitle>Recent workflows</CardTitle>
            <CardDescription>Open the builder to edit blocks and save to Firestore.</CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {!flows ? (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : flows.length ? (
              <ul className="divide-y">
                {flows.slice(0, 5).map((f) => (
                  <li key={f.id}>
                    <Link
                      href={`/workflows/${f.id}`}
                      className="flex items-center justify-between gap-3 py-3 hover:text-primary">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{f.name || 'Untitled flow'}</span>
                        <span className="text-xs text-muted-foreground">
                          {f.blocks.length} block{f.blocks.length === 1 ? '' : 's'}
                        </span>
                      </span>
                      <Badge variant={f.enabled ? 'secondary' : 'outline'}>{f.enabled ? 'On' : 'Off'}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No flows yet. Create one to open the visual canvas.</p>
            )}
            <Link href="/workflows" className={cn(buttonVariants({ variant: 'outline' }), 'mt-4')}>
              Open all workflows
              <ArrowRightIcon />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <SmartphoneIcon className="size-4" />
            </div>
            <CardTitle>Sync to phone</CardTitle>
            <CardDescription>
              In the app, open Tools → Flows → Sync. New and updated flows show up as skills the model can run
              on-device.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/workflows" className={cn(buttonVariants(), 'w-full')}>
              <PlusIcon />
              Open builder
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
