'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, firebaseReady } from '@/lib/firebase';

export function useAuth() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const ready = firebaseReady();

  useEffect(() => {
    if (!ready) {
      setUser(null);
      return;
    }
    return onAuthStateChanged(auth(), setUser);
  }, [ready]);

  return {
    user: user ?? null,
    loading: ready && user === undefined,
    ready,
  };
}
