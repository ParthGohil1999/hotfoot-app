'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GitBranchIcon, MoreHorizontalIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import { deleteFlow, emptyFlow, listFlows, saveFlow, type FlowDefinition } from '@/lib/firebase';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';

export default function WorkflowsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [flows, setFlows] = useState<FlowDefinition[] | null>(null);
  const [pendingDelete, setPendingDelete] = useState<FlowDefinition | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!user) return;
    void listFlows(user).then(setFlows);
  }, [user]);

  async function create() {
    if (!user) return;
    setCreating(true);
    try {
      const f = emptyFlow();
      f.name = 'Untitled flow';
      await saveFlow(user, f);
      router.push(`/workflows/${f.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create flow');
    } finally {
      setCreating(false);
    }
  }

  async function confirmDelete() {
    if (!user || !pendingDelete) return;
    const id = pendingDelete.cloudId ?? pendingDelete.id;
    try {
      await deleteFlow(user, id);
      setFlows((rows) => rows?.filter((f) => f.id !== pendingDelete.id && f.cloudId !== id) ?? null);
      toast.success('Flow deleted');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not delete');
    } finally {
      setPendingDelete(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
          <p className="mt-1 text-sm text-muted-foreground">Visual flows that sync to the phone as skills.</p>
        </div>
        <Button onClick={() => void create()} disabled={creating}>
          <PlusIcon />
          New flow
        </Button>
      </div>

      {!flows ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : flows.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {flows.map((f) => (
            <Card key={f.id} className="transition-colors hover:bg-accent/30">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/workflows/${f.id}`} className="min-w-0 flex-1">
                    <CardTitle className="truncate">{f.name || 'Untitled flow'}</CardTitle>
                    <CardDescription className="mt-1 line-clamp-2">
                      {f.description || `${f.blocks.length} block${f.blocks.length === 1 ? '' : 's'}`}
                    </CardDescription>
                  </Link>
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
                      <MoreHorizontalIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => router.push(`/workflows/${f.id}`)}>Open</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onClick={() => setPendingDelete(f)}>
                        <Trash2Icon />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>
              <CardContent className="flex items-center gap-2">
                <Badge variant="outline">
                  {f.blocks.length} block{f.blocks.length === 1 ? '' : 's'}
                </Badge>
                <Badge variant={f.enabled ? 'secondary' : 'outline'}>{f.enabled ? 'Enabled' : 'Disabled'}</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="py-12">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex size-12 items-center justify-center rounded-xl bg-muted">
              <GitBranchIcon className="size-5 text-muted-foreground" />
            </div>
            <CardTitle>No workflows yet</CardTitle>
            <CardDescription>Create a flow to open the visual canvas. Execution stays on-device.</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button onClick={() => void create()} disabled={creating}>
              <PlusIcon />
              Create your first flow
            </Button>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this flow?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.name || 'Untitled flow'} will be removed from Firestore. The phone will drop it on the
              next sync.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void confirmDelete()}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
