/** When a schedule restricts skills to a single flow, run that flow directly. */
export function soleAllowedFlowId(toolIds: string[]): string | undefined {
  const flows = toolIds.filter((id) => id.startsWith('flow:')).map((id) => id.slice('flow:'.length));
  return flows.length === 1 ? flows[0] : undefined;
}

export function soleAllowedFlowKey(toolIds: string[]): string | undefined {
  const flows = toolIds.filter((id) => id.startsWith('flow:'));
  return flows.length === 1 ? flows[0] : undefined;
}
