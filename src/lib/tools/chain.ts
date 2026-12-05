export function interpolate(
  template: string,
  ctx: { input: Record<string, unknown>; steps: Record<string, unknown>[] },
): string {
  return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_, path: string) => {
    const bits = String(path).trim().split('.');
    if (bits[0] === 'input') {
      const v = getPath(ctx.input, bits.slice(1).join('.'));
      return v == null ? '' : String(v);
    }
    if (bits[0] === 'steps') {
      const idx = Number(bits[1]) - 1;
      const row = ctx.steps[idx];
      if (!row) return '';
      if (bits.length === 2) return stringify(row);
      const v = getPath(row, bits.slice(2).join('.'));
      return v == null ? '' : String(v);
    }
    const v = getPath(ctx.input, bits.join('.'));
    return v == null ? '' : String(v);
  });
}

function getPath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  let cur: unknown = obj;
  for (const p of path.split('.').filter(Boolean)) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

export function stringify(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export function evalIf(
  spec: { left: string; op: 'equals' | 'contains' | 'exists'; right?: string } | undefined,
  ctx: { input: Record<string, unknown>; steps: Record<string, unknown>[] },
): boolean {
  if (!spec) return true;
  const left = interpolate(spec.left, ctx);
  if (spec.op === 'exists') return left.trim().length > 0 && left !== 'undefined' && left !== 'null';
  const right = interpolate(spec.right ?? '', ctx);
  if (spec.op === 'equals') return left === right;
  return left.toLowerCase().includes(right.toLowerCase());
}
