'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeftIcon, Loader2Icon, SaveIcon } from 'lucide-react';
import { toast } from 'sonner';
import { FlowCanvas } from '@/components/flow-canvas';
import { useAuth } from '@/hooks/use-auth';
import { listFlows, saveFlow, type FlowDefinition } from '@/lib/firebase';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

export default function WorkflowEditPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [flow, setFlow] = useState<FlowDefinition | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    void listFlows(user).then((rows) => {
      const found = rows.find((f) => f.id === id || f.cloudId === id) ?? null;
      setFlow(found);
      setMissing(!found);
    });
  }, [id, user]);

  async function onSave() {
    if (!user || !flow) return;
    setBusy(true);
    try {
      await saveFlow(user, flow);
      toast.success('Saved — pull to sync on the phone.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  if (missing) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold">Flow not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">It may have been deleted, or the id doesn’t match.</p>
        <Link href="/workflows" className={cn(buttonVariants({ variant: 'outline' }), 'mt-6')}>
          Back to workflows
        </Link>
      </div>
    );
  }

  if (!flow) {
    return (
      <div className="space-y-4 px-6 py-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-[480px] w-full" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/workflows" className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }))}>
            <ArrowLeftIcon />
            <span className="sr-only">Back</span>
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight">{flow.name || 'Edit flow'}</h1>
            <p className="text-xs text-muted-foreground">Visual canvas · same JSON as the phone editor</p>
          </div>
        </div>
        <Button onClick={() => void onSave()} disabled={busy}>
          {busy ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
          <CardDescription>Name and description show up in the phone’s flow list after sync.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={flow.name}
              onChange={(e) => setFlow({ ...flow, name: e.target.value })}
              placeholder="e.g. Hacker News filter"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="desc">Description</Label>
            <Textarea
              id="desc"
              rows={3}
              value={flow.description}
              onChange={(e) => setFlow({ ...flow, description: e.target.value })}
              placeholder="What this flow does"
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2">
            <div>
              <p className="text-sm font-medium">Enabled</p>
              <p className="text-xs text-muted-foreground">Disabled flows stay in the list but won’t run as skills.</p>
            </div>
            <Switch
              checked={flow.enabled}
              onCheckedChange={(checked) => setFlow({ ...flow, enabled: checked })}
            />
          </div>
        </CardContent>
      </Card>

      <FlowCanvas flow={flow} onChange={setFlow} />
    </div>
  );
}
