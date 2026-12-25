/**
 * Resolución lineal de placeholders `{{clave}}`.
 *
 * Se evita una expresión regular con cuantificadores anidados: el texto es
 * contenido editorial y no debe poder consumir CPU de forma no acotada.
 */
export function replacePlaceholders(
  text: string,
  values: Readonly<Record<string, string>>,
): string {
  let output = '';
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf('{{', cursor);
    if (start === -1) {
      output += text.slice(cursor);
      break;
    }
    const end = text.indexOf('}}', start + 2);
    if (end === -1) {
      output += text.slice(cursor);
      break;
    }
    output += text.slice(cursor, start);
    const key = text.slice(start + 2, end).trim();
    output += values[key] ?? '';
    cursor = end + 2;
  }
  return output;
}

export function extractPlaceholders(text: string): string[] {
  const found: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf('{{', cursor);
    if (start === -1) break;
    const end = text.indexOf('}}', start + 2);
    if (end === -1) break;
    found.push(text.slice(start + 2, end).trim());
    cursor = end + 2;
  }
  return found;
}
