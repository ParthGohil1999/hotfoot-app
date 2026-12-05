/** Shared flow JSON — phone linear editor and web React Flow canvas use the same shape. */

export type FlowBlockKind =
  | 'http'
  | 'web_search'
  | 'scrape'
  | 'llm'
  | 'template'
  | 'location'
  | 'open_url'
  | 'share'
  | 'clipboard';

export type FlowVariable = {
  name: string;
  defaultValue?: string;
  description?: string;
};

export type FlowBlock = {
  id: string;
  kind: FlowBlockKind;
  /** Block-specific config (url, method, headers, instructions, resultVar, …) */
  config: Record<string, string>;
};

export type FlowExample = {
  prompt: string;
  call: string;
};

export type FlowDefinition = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  variables: FlowVariable[];
  blocks: FlowBlock[];
  examples?: FlowExample[];
  updatedAt?: number;
  /** Firestore sync — optional on device-only flows */
  cloudId?: string | null;
};

export const MAX_FLOW_BLOCKS = 8;

export function snakeFlowName(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return s || 'flow';
}

export function emptyFlow(): FlowDefinition {
  return {
    id: `flow-${Date.now()}`,
    name: '',
    description: '',
    enabled: true,
    variables: [],
    blocks: [],
    updatedAt: Date.now(),
    cloudId: null,
  };
}

export function interpolateFlow(template: string, vars: Record<string, string>): string {
  return template.replace(/\$\{([^}]+)\}/g, (_, key: string) => {
    const k = String(key).trim();
    return vars[k] ?? '';
  });
}

export const FLOW_BLOCK_META: { kind: FlowBlockKind; title: string; blurb: string }[] = [
  { kind: 'http', title: 'API call', blurb: 'HTTP request to an allowed URL' },
  { kind: 'web_search', title: 'Web search', blurb: 'Live web lookup via Tavily' },
  { kind: 'scrape', title: 'Web scrape', blurb: 'Fetch page and extract plain text' },
  { kind: 'llm', title: 'LLM instruction', blurb: 'Run a prompt on the chat model' },
  { kind: 'template', title: 'Format text', blurb: 'Build the returned string' },
  { kind: 'location', title: 'Location', blurb: 'Read GPS coordinates' },
  { kind: 'open_url', title: 'Open link', blurb: 'Open a URL in the app or browser (YouTube, maps, …)' },
  { kind: 'share', title: 'Share', blurb: 'Open the system share sheet (Messages, WhatsApp, Mail, …)' },
  { kind: 'clipboard', title: 'Copy', blurb: 'Copy text to the clipboard' },
];

/** Seed HackerNews filter flow. */
export function hackerNewsExampleFlow(): FlowDefinition {
  return {
    id: 'flow-hn-example',
    name: 'hacker_news_filter',
    description:
      'Scrape Hacker News and filter headlines by topic. Pass topic and optional page (empty=front, newest=newest).',
    enabled: true,
    variables: [
      { name: 'hackerNewsURLPath', defaultValue: '', description: 'Empty for front page, or "newest"' },
      { name: 'topicOfInterest', defaultValue: 'AI and machine learning', description: 'Topic to filter for' },
      { name: 'pageContentFromSite', defaultValue: '' },
    ],
    blocks: [
      {
        id: 'b-scrape',
        kind: 'scrape',
        config: {
          url: 'https://news.ycombinator.com/${hackerNewsURLPath}',
          resultVar: 'pageContentFromSite',
        },
      },
      {
        id: 'b-llm',
        kind: 'llm',
        config: {
          instructions:
            'Extract links from this content relevant to: ${topicOfInterest}\n\nContent:\n${pageContentFromSite}\n\nReturn markdown links with brief descriptions. If none, say "No relevant articles found."',
          resultVar: '',
        },
      },
    ],
    examples: [
      { prompt: 'Find AI posts on Hacker News', call: '{"topicOfInterest":"AI","hackerNewsURLPath":""}' },
    ],
    updatedAt: Date.now(),
  };
}
