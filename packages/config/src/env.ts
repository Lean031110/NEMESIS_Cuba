/**
 * Validación declarativa de variables de entorno (prompt §5A). Puramente
 * funcional: recibe un registro de pares clave/valor y devuelve valores
 * validados o issues exactos, sin lanzar. El registro de parámetros de juego
 * (doc 44) es más amplio y llegará con la Fase B; aquí solo hay entorno.
 */

export interface EnvFieldSpec {
  name: string;
  required: boolean;
  fallback?: string;
  /** Patrón que debe cumplir el valor final (tras fallback). */
  pattern?: RegExp;
  /** Descripción para mensajes de error y .env.example. */
  description: string;
}

export interface EnvIssue {
  field: string;
  message: string;
}

export interface EnvResult {
  values: Record<string, string> | null;
  issues: EnvIssue[];
}

export function readEnv(
  source: Record<string, string | undefined>,
  specs: readonly EnvFieldSpec[],
): EnvResult {
  const issues: EnvIssue[] = [];
  const values: Record<string, string> = {};

  for (const spec of specs) {
    const raw = source[spec.name];

    if (raw === undefined || raw === '') {
      if (spec.required && spec.fallback === undefined) {
        issues.push({ field: spec.name, message: 'requerida y sin valor' });
        continue;
      }
      if (spec.fallback !== undefined) {
        values[spec.name] = spec.fallback;
        continue;
      }
      issues.push({ field: spec.name, message: 'sin valor y sin fallback definido' });
      continue;
    }

    if (spec.pattern && !spec.pattern.test(raw)) {
      issues.push({ field: spec.name, message: `no cumple el formato esperado: ${raw}` });
      continue;
    }

    values[spec.name] = raw;
  }

  return { values: issues.length === 0 ? values : null, issues };
}
