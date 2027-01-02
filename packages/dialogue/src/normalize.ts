/**
 * Normalización determinista de entrada escrita.
 *
 * No interpreta HTML, no ejecuta nada y no depende del locale del proceso:
 * quita diacríticos, unifica minúsculas, colapsa espacios y limita tamaño y
 * tokens antes de indexar o comparar.
 */

export const MAX_INPUT_CHARS = 280;
export const MAX_TOKENS = 40;

/**
 * Palabras vacías que no aportan intención. Se conservan los interrogativos
 * (`que`, `como`, `cuando`, `donde`, `cuanto`) porque distinguen intenciones.
 */
const STOPWORDS = new Set([
  'a',
  'al',
  'algo',
  'de',
  'del',
  'el',
  'ella',
  'ellos',
  'en',
  'es',
  'esa',
  'ese',
  'eso',
  'esta',
  'este',
  'esto',
  'la',
  'las',
  'le',
  'les',
  'lo',
  'los',
  'me',
  'mi',
  'mis',
  'mucho',
  'muy',
  'nos',
  'o',
  'os',
  'para',
  'pero',
  'por',
  'se',
  'sin',
  'soy',
  'su',
  'sus',
  'te',
  'ti',
  'tu',
  'tus',
  'un',
  'una',
  'uno',
  'unos',
  'y',
  'ya',
  'yo',
]);

/** Sustituciones de jerga cubana que no deben cambiar la intención. */
const COLLOQUIALISMS: Readonly<Record<string, string>> = Object.freeze({
  asere: 'amigo',
  compay: 'amigo',
  socio: 'amigo',
  yuma: 'extranjero',
  quevola: 'que bola',
  quivol: 'que bola',
  'q tal': 'que tal',
  klk: 'que bola',
  xq: 'porque',
  pq: 'porque',
  tq: 'te quiero',
  nsa: 'no se',
  oye: 'escucha',
  oiga: 'escucha',
  senor: 'senor',
  senora: 'senora',
});

/** Sustituye controles por espacio sin usar expresiones con caracteres de control. */
function stripControlCharacters(value: string, keepLineBreaks: boolean): string {
  let output = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 127 || (code < 32 && !(keepLineBreaks && (code === 9 || code === 10)))) {
      output += ' ';
    } else {
      output += char;
    }
  }
  return output;
}

export function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Texto normalizado: minúsculas, sin diacríticos, solo letras/números/espacios. */
export function normalizeText(value: string): string {
  const bounded = value.slice(0, MAX_INPUT_CHARS);
  const lowered = stripDiacritics(bounded).toLowerCase();
  const cleaned = stripControlCharacters(lowered, false)
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let text = cleaned;
  for (const [from, to] of Object.entries(COLLOQUIALISMS)) {
    if (text === from) {
      text = to;
      break;
    }
    text = text.replace(new RegExp(`\\b${from}\\b`, 'g'), to);
  }
  return text.replace(/\s+/g, ' ').trim();
}

export function tokenize(value: string): string[] {
  const normalized = normalizeText(value);
  if (normalized.length === 0) return [];
  return normalized.split(' ').slice(0, MAX_TOKENS);
}

export function contentTokens(value: string): string[] {
  return tokenize(value).filter((token) => !STOPWORDS.has(token));
}

export function isStopword(token: string): boolean {
  return STOPWORDS.has(token);
}

/** Distancia de Levenshtein acotada: devuelve `max + 1` si se supera el límite. */
export function boundedLevenshtein(left: string, right: string, max: number): number {
  if (left === right) return 0;
  if (Math.abs(left.length - right.length) > max) return max + 1;
  if (max <= 0) return max + 1;
  const previous = new Array<number>(right.length + 1);
  const current = new Array<number>(right.length + 1);
  for (let column = 0; column <= right.length; column += 1) previous[column] = column;
  for (let row = 1; row <= left.length; row += 1) {
    current[0] = row;
    let rowMin = current[0] ?? 0;
    for (let column = 1; column <= right.length; column += 1) {
      const substitution =
        (previous[column - 1] ?? 0) + (left[row - 1] === right[column - 1] ? 0 : 1);
      const insertion = (current[column - 1] ?? 0) + 1;
      const deletion = (previous[column] ?? 0) + 1;
      const value = Math.min(substitution, insertion, deletion);
      current[column] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > max) return max + 1;
    for (let column = 0; column <= right.length; column += 1) {
      previous[column] = current[column] ?? 0;
    }
  }
  return previous[right.length] ?? max + 1;
}

/**
 * Sanitiza texto escrito antes de devolverlo al cliente. El cliente React ya
 * escapa al renderizar; aquí se eliminan controles y se limita longitud para
 * que un paquete defectuoso no pueda inflar la respuesta.
 */
export function sanitizeOutgoingText(value: string, maxLength = 600): string {
  return stripControlCharacters(value, true)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength);
}
