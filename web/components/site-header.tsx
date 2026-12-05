'use client';

import Link from 'next/link';
import { useAuth } from '@/hooks/use-auth';
import { Brand } from '@/components/brand';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function SiteHeader() {
  const { user, loading } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4">
        <Brand />
        <nav className="flex items-center gap-1">
          {loading ? null : user ? (
            <>
              <Link href="/home" className={cn(buttonVariants({ variant: 'ghost' }))}>
                Dashboard
              </Link>
              <Link href="/workflows" className={cn(buttonVariants())}>
                Workflows
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className={cn(buttonVariants({ variant: 'ghost' }))}>
                Log in
              </Link>
              <Link href="/signup" className={cn(buttonVariants())}>
                Get started
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
