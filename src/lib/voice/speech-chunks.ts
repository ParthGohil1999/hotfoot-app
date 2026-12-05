/** Split spoken text into sentence-sized chunks for sequential TTS playback. */
export function splitForSpeech(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const parts: string[] = [];
  const re = /[^.!?…]+[.!?…]+(?:\s+|$)|[^.!?…]+$/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(trimmed)) !== null) {
    const sentence = match[0].trim();
    if (sentence.length >= 2) parts.push(sentence);
  }
  return parts.length ? parts : [trimmed];
}
