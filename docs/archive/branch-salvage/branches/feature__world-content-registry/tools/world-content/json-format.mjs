import { format } from 'prettier';

// Prettier is the repository's formatter of record. Generated JSON must be
// byte-identical to `prettier --write` so regeneration never fails the gate.
export async function formatJson(value) {
  return format(JSON.stringify(value, null, 2), {
    parser: 'json',
    printWidth: 100,
  });
}
