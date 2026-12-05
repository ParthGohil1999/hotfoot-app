import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

type DrawerCtx = {
  open: boolean;
  setOpen: (v: boolean) => void;
  conversationId: string;
  setConversationId: (id: string) => void;
  newChat: () => void;
};

const Ctx = createContext<DrawerCtx | null>(null);

export function AppNavProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState('default');

  const newChat = useCallback(() => {
    setConversationId(`c-${Date.now()}`);
    setOpen(false);
  }, []);

  const value = useMemo(
    () => ({ open, setOpen, conversationId, setConversationId, newChat }),
    [open, conversationId, newChat],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppNav() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAppNav must be inside AppNavProvider');
  return ctx;
}
