function splitLongWords(rawWords: readonly string[], maxCharsPerLine: number): string[] {
  const words: string[] = [];
  for (const word of rawWords) {
    if (word.length <= maxCharsPerLine) {
      words.push(word);
    } else {
      for (let i = 0; i < word.length; i += maxCharsPerLine) {
        words.push(word.slice(i, i + maxCharsPerLine));
      }
    }
  }
  return words;
}

/**
 * Divide títulos largos en hasta 4 líneas equilibradas dentro de la tarjeta SVG.
 */
export function wrapTextLines(text: string, maxCharsPerLine = 17): string[] {
  const rawWords = String(text || '')
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean);
  if (rawWords.length === 0) return ['SIN NOMBRE'];

  const words = splitLongWords(rawWords, maxCharsPerLine);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    if (!currentLine) {
      currentLine = word;
    } else if (currentLine.length + 1 + word.length <= maxCharsPerLine) {
      currentLine = `${currentLine} ${word}`;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);

  if (lines.length > 4) {
    return [lines[0]!, lines[1]!, lines[2]!, lines.slice(3).join(' ')];
  }
  return lines;
}

/**
 * Calcula tamaño de fuente adaptativo para que el texto quepa dentro del rectángulo.
 */
export function computeAdaptiveFontSize(
  lines: readonly string[],
  width: number,
  height: number,
  isStaff: boolean,
): number {
  const maxLineLen = Math.max(...lines.map((l) => l.length), 1);
  const maxByWidth = (width - 10) / (maxLineLen * 0.64);
  const maxByHeight = (height - 8) / (lines.length * 1.28);
  const baseSize = isStaff ? 8.2 : 9.2;
  return Math.max(5.5, Math.min(baseSize, maxByWidth, maxByHeight));
}
