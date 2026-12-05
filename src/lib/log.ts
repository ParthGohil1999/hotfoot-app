function clip(s: string, n = 240) {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

export function logChat(step: string, extra?: Record<string, unknown>) {
  if (extra && Object.keys(extra).length) {
    console.log('[chat]', step, extra);
  } else {
    console.log('[chat]', step);
  }
}

export function logChatMessage(role: string, content: string) {
  console.log('[chat]', role, clip(content, 400));
}

export function logDraft(step: string, extra?: Record<string, unknown>) {
  if (extra && Object.keys(extra).length) {
    console.log('[draft]', step, extra);
  } else {
    console.log('[draft]', step);
  }
}

export { clip };
