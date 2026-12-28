// Formato canónico de los JSON generados.
//
// Prettier es el formateador del repositorio. Los generadores escriben con esta
// función para que `npm run format:check` no detecte deriva al regenerar. Es una
// dependencia de desarrollo: el runtime del registro sigue sin dependencias.

import { format } from 'prettier';

export async function formatJson(value) {
  return format(JSON.stringify(value, null, 2), {
    parser: 'json',
    printWidth: 100,
  });
}

export async function formatJsonFile(value) {
  return `${await formatJson(value)}\n`;
}

/**
 * Documento geográfico legible pero compacto: cabecera indentada y un elemento
 * por línea. Las colecciones de geometría no se expanden coordenada por
 * coordenada porque multiplican el tamaño del archivo sin aportar revisión.
 * Es determinista: mismo valor, mismos bytes.
 */
export function formatGeoDocument(value, arrayKey) {
  const { [arrayKey]: items, ...header } = value;
  const head = JSON.stringify(header, null, 2);
  const open = head.slice(0, head.lastIndexOf('\n}'));
  const body = items.map((item) => `    ${JSON.stringify(item)}`).join(',\n');
  return `${open},\n  "${arrayKey}": [\n${body}\n  ]\n}\n`;
}
