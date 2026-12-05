/** Fill {{param}} and {{input.param}} from Send / chat values. */
export function fillMustache(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_, path: string) => {
    const key = String(path).trim().replace(/^input\./, '');
    const hit = values[key];
    return hit == null ? '' : hit;
  });
}

export function hostOfUrl(url: string): string | null {
  const cleaned = url.trim().replace(/\{\{[^}]+\}\}/g, 'x');
  if (!cleaned) return null;
  try {
    const href = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    return new URL(href).hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

export function normalizeUrl(raw: string): string {
  const t = raw.trim();
  if (!t || t.includes('{{')) return t;
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}
