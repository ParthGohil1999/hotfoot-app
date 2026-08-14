export type DeclarativeTool = {
  id: string;
  name: string;
  description: string;
  needsNetwork: boolean;
  action: 'http' | 'location' | 'template';
  params: {
    url?: string;
    method?: string;
    domainAllowlist?: string[];
    template?: string;
  };
};

export function toLlmTool(tool: DeclarativeTool) {
  return {
    name: tool.name,
    description: tool.description,
    parameters: {
      type: 'object' as const,
      properties: {
        input: { type: 'string', description: 'Tool input' },
      },
      required: ['input'],
    },
  };
}
