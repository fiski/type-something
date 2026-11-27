export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

export function firstLine(text: string, max = 60): string {
  const line = text.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  return line.length > max ? `${line.slice(0, max)}…` : line
}
