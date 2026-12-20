// Deterministic, explicitly separate tool-assisted comparison arm.
// Never use as a substitute for the raw model's response or its score.
export function solveResearchArithmetic(prompt: string): string | null {
  const match = /^What is (-?\d{1,6}) (plus|minus|times|divided by) (-?\d{1,6})\? Reply with the number only\.$/i.exec(prompt.trim());
  if (!match) return null;
  const a = Number(match[1]), b = Number(match[3]);
  let result: number;
  switch (match[2].toLowerCase()) {
    case 'plus': result = a + b; break;
    case 'minus': result = a - b; break;
    case 'times': result = a * b; break;
    case 'divided by':
      if (b === 0 || a % b !== 0) return null;
      result = a / b; break;
    default: return null;
  }
  return Number.isSafeInteger(result) ? String(result) : null;
}
