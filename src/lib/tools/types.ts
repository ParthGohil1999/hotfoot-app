import { toolSchemaType } from '@/lib/models/capabilities';

export type ToolInputType = 'string' | 'number' | 'boolean';

export type ToolInputField = {
  name: string;
  type: ToolInputType;
  description: string;
  required: boolean;
  /** Shown as choose-option chips in chat and Test. Last row is always a custom text box. */
  choices?: string[];
};

export type ToolAction =
  | 'location'
  | 'open_url'
  | 'share'
  | 'clipboard'
  | 'haptics'
  | 'notify'
  | 'read_file'
  | 'use_photo'
  | 'http'
  | 'web_search'
  | 'et_ocr'
  | 'et_classify'
  | 'et_detect'
  | 'et_t2i'
  | 'template';

export type StepIf = {
  left: string;
  op: 'equals' | 'contains' | 'exists';
  right?: string;
};

export type ToolStep = {
  action: ToolAction;
  args: Record<string, string>;
  if?: StepIf;
};

export type DeclarativeTool = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  builtin?: boolean;
  needsNetwork: boolean;
  inputs: ToolInputField[];
  steps: ToolStep[];
  domainAllowlist: string[];
  archived?: boolean;
  publishedId?: string | null;
  createdAt?: number;
};

export type ToolStepResult = {
  action: ToolAction;
  ok: boolean;
  skipped?: boolean;
  output: string;
};

export type ToolRunResult = {
  ok: boolean;
  output: string;
  needsNetwork?: boolean;
  steps: ToolStepResult[];
};

export type ToolHit = {
  name: string;
  output: string;
  steps?: ToolStepResult[];
  summary?: string;
  params?: Record<string, unknown>;
  icon?: 'weather' | 'pin' | 'search' | 'http' | 'tool' | 'code' | 'mail' | 'table';
};

export const ACTION_META: {
  action: ToolAction;
  title: string;
  blurb: string;
  needsNetwork?: boolean;
}[] = [
  { action: 'web_search', title: 'Web search', blurb: 'Look up the live web', needsNetwork: true },
  { action: 'http', title: 'HTTP', blurb: 'Call an allowed URL', needsNetwork: true },
  { action: 'location', title: 'Location', blurb: 'Read GPS and return lat/lng' },
  { action: 'open_url', title: 'Open URL', blurb: 'Open a link in the browser' },
  { action: 'share', title: 'Share', blurb: 'Open the system share sheet' },
  { action: 'clipboard', title: 'Clipboard', blurb: 'Copy text on this phone' },
  { action: 'notify', title: 'Notify', blurb: 'Show an in-app alert' },
  { action: 'template', title: 'Format text', blurb: 'Build the string returned to the model' },
  { action: 'haptics', title: 'Haptics', blurb: 'Play a tap on the device' },
  { action: 'read_file', title: 'Read file', blurb: 'Read a text file path' },
  { action: 'use_photo', title: 'Use photo', blurb: 'Pass the chat photo into later steps' },
  { action: 'et_ocr', title: 'OCR', blurb: 'Read text in a photo (needs OCR model)' },
  { action: 'et_classify', title: 'Classify', blurb: 'Label a photo (needs classify model)' },
  { action: 'et_detect', title: 'Detect', blurb: 'Find objects in a photo (needs detect model)' },
  { action: 'et_t2i', title: 'Make image', blurb: 'Generate from a prompt (needs T2I model)' },
];

/** Add-step picker — vision/OCR/classify live on Models, not Tools. */
export const PICKABLE_ACTIONS: ToolAction[] = [
  'web_search',
  'http',
  'location',
  'open_url',
  'share',
  'clipboard',
  'notify',
  'template',
];

export function pickableActionMeta(): typeof ACTION_META {
  const allow = new Set(PICKABLE_ACTIONS);
  return ACTION_META.filter((a) => allow.has(a.action));
}

export function displayTitle(tool: { id: string; name: string }): string {
  if (tool.id === 'builtin-web-search' || tool.name === 'web_search') return 'Web search';
  if (tool.id === 'builtin-weather' || tool.name === 'get_weather') return 'Weather';
  const label = tool.name.trim();
  if (!label) return 'New tool';
  return label.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function isCatalogBuiltin(tool: { id: string }): boolean {
  return tool.id === 'builtin-web-search' || tool.id === 'builtin-weather';
}

const HIDDEN_TOOL_NAMES = new Set([
  'classify_image',
  'detect_objects',
  'segment_instances',
  'segment_semantics',
  'estimate_pose',
  'style_transfer',
  'ocr_image',
  'ocr_vertical',
  'generate_image',
  'embed_image',
  'redact_pii',
  'share_location',
  'show_map',
]);

/** Vision leftovers and dropped templates — they belong on Models, not Tools. */
export function isHiddenCatalogTool(tool: {
  id: string;
  name: string;
  steps?: { action: string }[];
}): boolean {
  if (tool.id.startsWith('et-') || tool.id === 'builtin-maps') return true;
  if (HIDDEN_TOOL_NAMES.has(tool.name)) return true;
  if (tool.steps?.some((s) => s.action.startsWith('et_'))) return true;
  return false;
}

export function isYoursTool(tool: {
  id: string;
  name: string;
  builtin?: boolean;
  steps?: { action: string }[];
}): boolean {
  if (tool.builtin || tool.id.startsWith('et-') || tool.id.startsWith('builtin-')) return false;
  return !isHiddenCatalogTool(tool);
}

export function snakeName(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return s || 'tool';
}

export function emptyTool(): DeclarativeTool {
  return {
    id: `tool-${Date.now()}`,
    name: '',
    description: '',
    enabled: true,
    needsNetwork: true,
    inputs: [],
    steps: [{ action: 'http', args: { url: 'https://', method: 'GET' } }],
    domainAllowlist: [],
    archived: false,
    publishedId: null,
    createdAt: Date.now(),
  };
}

function oneInput(name = 'input'): ToolInputField[] {
  return [{ name, type: 'string', description: 'Tool input', required: true }];
}

function asInputs(raw: unknown): ToolInputField[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((row, i) => {
    const o = row && typeof row === 'object' ? (row as Record<string, unknown>) : {};
    const type: ToolInputType = o.type === 'number' || o.type === 'boolean' ? o.type : 'string';
    const choices = Array.isArray(o.choices)
      ? o.choices.map((c) => String(c).trim()).filter(Boolean)
      : undefined;
    return {
      name: snakeName(String(o.name ?? `param${i + 1}`)),
      type,
      description: String(o.description ?? ''),
      required: o.required !== false,
      ...(choices?.length ? { choices } : {}),
    };
  });
}

/** Map stored JSON (new recipes or old {action,params}) into a recipe. */
export function parseToolDefinition(
  id: string,
  name: string,
  description: string,
  definitionJson: string,
  needsNetwork: number,
): DeclarativeTool {
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(definitionJson) as Record<string, unknown>;
  } catch {
    raw = {};
  }
  if (Array.isArray(raw.steps)) {
    return {
      id,
      name,
      description,
      enabled: raw.enabled !== false,
      builtin: Boolean(raw.builtin),
      needsNetwork: Boolean(needsNetwork) || Boolean(raw.needsNetwork),
      inputs: asInputs(raw.inputs),
      steps: raw.steps as ToolStep[],
      domainAllowlist: Array.isArray(raw.domainAllowlist)
        ? (raw.domainAllowlist as string[])
        : [],
      archived: Boolean(raw.archived),
      publishedId: typeof raw.publishedId === 'string' ? raw.publishedId : null,
    };
  }
  const action = String(raw.action ?? 'template') as ToolAction | 'et' | 'location' | 'http' | 'template';
  const params = (raw.params ?? {}) as { url?: string; method?: string; domainAllowlist?: string[]; template?: string };
  const allow = params.domainAllowlist ?? [];
  if (action === 'et') {
    const etMap: Record<string, ToolAction> = {
      classify_image: 'et_classify',
      detect_objects: 'et_detect',
      ocr_image: 'et_ocr',
      generate_image: 'et_t2i',
    };
    const next = etMap[name] ?? 'template';
    return {
      id,
      name,
      description,
      enabled: false,
      builtin: id.startsWith('et-'),
      needsNetwork: false,
      inputs: [
        { name: 'image', type: 'string', description: 'file:// image path', required: false },
        { name: 'input', type: 'string', description: 'Text prompt', required: false },
      ],
      steps: [{ action: next, args: { image: '{{input.image}}', input: '{{input.input}}' } }],
      domainAllowlist: [],
    };
  }
  if (action === 'http') {
    return {
      id,
      name,
      description,
      enabled: true,
      needsNetwork: true,
      inputs: oneInput(),
      steps: [
        {
          action: 'http',
          args: {
            url: params.url ? `${params.url}` : '{{input.input}}',
            method: params.method ?? 'GET',
          },
        },
      ],
      domainAllowlist: allow,
    };
  }
  if (action === 'location') {
    return {
      id,
      name,
      description,
      enabled: true,
      builtin: id === 'builtin-maps',
      needsNetwork: Boolean(needsNetwork),
      inputs: [{ name: 'title', type: 'string', description: 'Map pin title', required: false }],
      steps: [{ action: 'location', args: { title: '{{input.title}}' } }],
      domainAllowlist: [],
    };
  }
  return {
    id,
    name,
    description,
    enabled: true,
    needsNetwork: Boolean(needsNetwork),
    inputs: oneInput(),
    steps: [
      {
        action: 'template',
        args: { text: params.template ?? '{{input.input}}' },
      },
    ],
    domainAllowlist: allow,
  };
}

export function serializeToolDefinition(tool: DeclarativeTool): string {
  return JSON.stringify({
    enabled: tool.enabled,
    builtin: tool.builtin ?? false,
    inputs: tool.inputs,
    steps: tool.steps,
    domainAllowlist: tool.domainAllowlist,
    needsNetwork: tool.needsNetwork,
    archived: tool.archived ?? false,
    publishedId: tool.publishedId ?? null,
  });
}

export function requestPreview(tool: DeclarativeTool): { method: string; host: string; url: string } {
  const http = tool.steps.find((s) => s.action === 'http');
  if (http) {
    const url = http.args.url || '';
    let host = '';
    try {
      host = new URL(url.replace(/\{\{[^}]+\}\}/g, 'x')).hostname;
    } catch {
      host = url.replace(/^https?:\/\//, '').split('/')[0] ?? '';
    }
    return { method: (http.args.method || 'GET').toUpperCase(), host, url };
  }
  if (tool.steps.some((s) => s.action === 'web_search')) {
    return { method: 'POST', host: 'api.tavily.com', url: 'https://api.tavily.com/search' };
  }
  return { method: 'GET', host: '', url: '' };
}

export function toolMetaLine(tool: { inputs: ToolInputField[]; createdAt?: number }): string {
  const n = tool.inputs.length;
  const params = n === 1 ? '1 param' : `${n} params`;
  const d = new Date(tool.createdAt ?? Date.now());
  return `${params} • ${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

export function toLlmTool(
  tool: DeclarativeTool,
  slug?: string,
): {
  name: string;
  description: string;
  parameters: {
    type: 'object' | 'dict';
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
} {
  const properties: Record<string, { type: string; description: string }> = {};
  const required: string[] = [];
  for (const f of tool.inputs) {
    const enumHint = f.choices?.length ? ` One of: ${f.choices.join(', ')}.` : '';
    properties[f.name] = {
      type: f.type === 'number' ? 'number' : f.type === 'boolean' ? 'boolean' : 'string',
      description: `${f.description || f.name}${enumHint}`.trim(),
    };
    if (f.required) required.push(f.name);
  }
  if (!tool.inputs.length) {
    properties.input = { type: 'string', description: 'Optional extra context' };
  }
  return {
    name: tool.name,
    description: tool.description,
    parameters: {
      type: toolSchemaType(slug ?? 'hammer'),
      properties,
      required,
    },
  };
}
