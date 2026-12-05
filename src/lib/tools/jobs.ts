import type { ComponentProps } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

import type { ToolAction, ToolInputField, ToolStep } from '@/lib/tools/types';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type SimpleJob = {
  action: ToolAction;
  title: string;
  blurb: string;
  icon: IconName;
  hint?: string;
};

/** Kid-friendly jobs offered when building a tool. No OCR / classify / vision. */
export const SIMPLE_JOBS: SimpleJob[] = [
  {
    action: 'web_search',
    title: 'Search the web',
    blurb: 'Find news, scores, and facts.',
    icon: 'search-outline',
  },
  {
    action: 'open_url',
    title: 'Open a website',
    blurb: 'Open a page in the browser.',
    icon: 'open-outline',
    hint: 'Website address',
  },
  {
    action: 'share',
    title: 'Share',
    blurb: 'Send with Messages, Mail, or another app.',
    icon: 'share-outline',
    hint: 'What to share (leave blank to use the chat)',
  },
  {
    action: 'clipboard',
    title: 'Copy text',
    blurb: 'Copy something so you can paste it.',
    icon: 'copy-outline',
    hint: 'Text to copy (leave blank to use the chat)',
  },
  {
    action: 'notify',
    title: 'Show a message',
    blurb: 'Pop up a note on this phone.',
    icon: 'notifications-outline',
    hint: 'What the note says',
  },
  {
    action: 'location',
    title: 'Use my location',
    blurb: 'Read where this phone is.',
    icon: 'location-outline',
  },
  {
    action: 'http',
    title: 'Look up a website',
    blurb: 'Get information from a page, like a forecast.',
    icon: 'cloud-outline',
    hint: 'Website address',
  },
  {
    action: 'template',
    title: 'Always reply with this',
    blurb: 'Say the same thing every time.',
    icon: 'chatbubble-outline',
    hint: 'The reply',
  },
];

export function jobFor(action: ToolAction): SimpleJob | undefined {
  return SIMPLE_JOBS.find((j) => j.action === action);
}

export function defaultStepFor(action: ToolAction): ToolStep {
  if (action === 'http') return { action, args: { url: 'https://', method: 'GET' } };
  if (action === 'web_search') return { action, args: { query: '{{input.ask}}' } };
  if (action === 'open_url') return { action, args: { url: 'https://' } };
  if (action === 'share' || action === 'clipboard' || action === 'template') {
    return { action, args: { text: '{{input.ask}}' } };
  }
  if (action === 'notify') return { action, args: { title: 'Wingman', text: '{{input.ask}}' } };
  if (action === 'location') return { action, args: { title: 'Me' } };
  return { action, args: {} };
}

export function fieldKeyFor(action: ToolAction): string | null {
  switch (action) {
    case 'http':
    case 'open_url':
      return 'url';
    case 'share':
    case 'clipboard':
    case 'template':
      return 'text';
    case 'notify':
      return 'text';
    default:
      return null;
  }
}

export function usesChatText(value: string): boolean {
  return /\{\{input\.\w+\}\}/.test(value);
}

export function inputsFromSteps(steps: ToolStep[]): ToolInputField[] {
  const names = new Set<string>();
  for (const step of steps) {
    for (const value of Object.values(step.args ?? {})) {
      for (const hit of String(value).matchAll(/\{\{input\.([a-z0-9_]+)\}\}/gi)) {
        names.add(hit[1]);
      }
    }
  }
  return [...names].map((name) => ({
    name,
    type: 'string' as const,
    description:
      name === 'city' ? 'City name' : name === 'query' || name === 'ask' ? 'What they asked' : 'Something this tool needs',
    required: name !== 'city',
  }));
}

export function domainsFromSteps(steps: ToolStep[]): string[] {
  const hosts = new Set<string>();
  for (const step of steps) {
    const url = step.args.url?.trim();
    if (!url || url.includes('{{')) continue;
    try {
      const href = url.startsWith('http') ? url : `https://${url}`;
      const host = new URL(href).hostname;
      if (host) hosts.add(host.replace(/^www\./, ''));
    } catch {
      /* skip */
    }
  }
  return [...hosts];
}

export function friendlyInputLabel(name: string): string {
  if (name === 'city') return 'City (leave empty for nearby)';
  if (name === 'query' || name === 'ask') return 'Try it with this';
  return name.replace(/_/g, ' ');
}
