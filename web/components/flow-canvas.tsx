'use client';

import { useCallback, useMemo } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Node,
} from 'reactflow';
import 'reactflow/dist/style.css';

import type { FlowDefinition } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const BLOCK_KINDS = ['http', 'web_search', 'scrape', 'llm', 'template', 'location', 'json_pick'] as const;

/** Aligns with mobile CapabilityDefinition — examples indexed for chat routing. */
export type CanvasFlow = FlowDefinition;

function flowToNodes(flow: FlowDefinition): Node[] {
  const nodes: Node[] = [
    { id: 'info', type: 'input', position: { x: 80, y: 40 }, data: { label: `Flow: ${flow.name || 'Untitled'}` } },
    { id: 'vars', position: { x: 80, y: 140 }, data: { label: `Variables (${flow.variables.length})` } },
  ];
  flow.blocks.forEach((b, i) => {
    nodes.push({
      id: b.id,
      position: { x: 80, y: 240 + i * 100 },
      data: { label: `${b.kind}: ${Object.values(b.config)[0]?.slice(0, 40) ?? ''}` },
    });
  });
  nodes.push({
    id: 'complete',
    type: 'output',
    position: { x: 80, y: 240 + flow.blocks.length * 100 },
    data: { label: 'Complete' },
  });
  return nodes;
}

function nodesToFlow(nodes: Node[], flow: FlowDefinition): FlowDefinition {
  const blockNodes = nodes.filter((n) => BLOCK_KINDS.some((k) => String(n.data.label).startsWith(k)));
  return {
    ...flow,
    blocks: blockNodes.map((n) => {
      const existing = flow.blocks.find((b) => b.id === n.id);
      const kind = String(n.data.label).split(':')[0] as FlowDefinition['blocks'][0]['kind'];
      return existing ?? { id: n.id, kind, config: { url: 'https://' } };
    }),
    updatedAt: Date.now(),
  };
}

type Props = {
  flow: FlowDefinition;
  onChange: (f: FlowDefinition) => void;
};

export function FlowCanvas({ flow, onChange }: Props) {
  const initial = useMemo(() => flowToNodes(flow), [flow.id]);
  const [nodes, setNodes, onNodesChange] = useNodesState(initial);
  const edges = useMemo(() => {
    const ids = nodes.map((n) => n.id);
    return ids.slice(0, -1).map((id, i) => ({ id: `e-${id}`, source: id, target: ids[i + 1] }));
  }, [nodes]);
  const [, setEdges, onEdgesChange] = useEdgesState(edges);

  const onConnect = useCallback((c: Connection) => setEdges((eds) => addEdge(c, eds)), [setEdges]);

  function addBlock(kind: string) {
    const id = `b-${Date.now()}`;
    setNodes((ns) => {
      const complete = ns.find((n) => n.id === 'complete');
      const rest = ns.filter((n) => n.id !== 'complete');
      const next = [
        ...rest,
        { id, position: { x: 80, y: 240 + rest.length * 100 }, data: { label: `${kind}: new block` } },
        complete ?? { id: 'complete', type: 'output', position: { x: 80, y: 400 }, data: { label: 'Complete' } },
      ];
      onChange(nodesToFlow(next, flow));
      return next;
    });
  }

  return (
    <Card className="overflow-hidden py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>Canvas</CardTitle>
        <CardDescription>Add blocks, then save. Execution stays on the phone.</CardDescription>
        <div className="flex flex-wrap gap-1.5 pt-2">
          {BLOCK_KINDS.map((k) => (
            <Button key={k} type="button" variant="outline" size="sm" onClick={() => addBlock(k)}>
              + {k}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="h-[480px]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            fitView
            proOptions={{ hideAttribution: true }}>
            <Background color="oklch(1 0 0 / 8%)" gap={20} />
            <Controls />
            <MiniMap
              maskColor="oklch(0.08 0 0 / 70%)"
              nodeColor="oklch(0.623 0.214 259.815)"
              pannable
              zoomable
            />
          </ReactFlow>
        </div>
      </CardContent>
    </Card>
  );
}
