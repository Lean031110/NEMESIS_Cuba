export type JsonPrimitive = string | number | boolean | null;

export type ComparisonOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in';

export interface FieldCondition {
  readonly field: string;
  readonly op: ComparisonOp;
  readonly value: JsonPrimitive | readonly JsonPrimitive[];
}

export type Condition =
  | { readonly all: readonly Condition[] }
  | { readonly any: readonly Condition[] }
  | { readonly not: Condition }
  | FieldCondition;

export type PolicyAction =
  | { readonly type: 'allow'; readonly reason?: string }
  | { readonly type: 'deny'; readonly reason?: string }
  | { readonly type: 'set'; readonly field: string; readonly value: JsonPrimitive };

export interface PolicyDefinition {
  readonly conditions: Condition;
  readonly actions: readonly PolicyAction[];
}

export type PolicyContext = Readonly<Record<string, unknown>>;

export interface PolicyDecision {
  readonly matched: boolean;
  readonly decision: 'allow' | 'deny' | 'abstain';
  readonly assignments: Readonly<Record<string, JsonPrimitive>>;
  readonly reason: string | null;
}

export class PolicyError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'PolicyError';
    this.code = code;
  }
}

const FIELD_PATTERN = /^[A-Za-z_][A-Za-z0-9_.]{0,127}$/;
const OPS: readonly ComparisonOp[] = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in'];
const MAX_DEPTH = 8;
const MAX_BRANCHES = 32;
const MAX_ACTIONS = 32;

function assertPrimitive(value: unknown): asserts value is JsonPrimitive {
  if (
    value !== null &&
    typeof value !== 'string' &&
    typeof value !== 'number' &&
    typeof value !== 'boolean'
  ) {
    throw new PolicyError('invalid_value', 'el valor debe ser primitivo JSON');
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new PolicyError('invalid_value', 'el número debe ser finito');
  }
}

function assertField(field: unknown): asserts field is string {
  if (typeof field !== 'string' || !FIELD_PATTERN.test(field)) {
    throw new PolicyError('invalid_field', 'campo inválido');
  }
}

export function assertCondition(condition: unknown, depth = 0): asserts condition is Condition {
  if (depth > MAX_DEPTH) {
    throw new PolicyError('condition_too_deep', 'condición demasiado profunda');
  }
  if (typeof condition !== 'object' || condition === null) {
    throw new PolicyError('invalid_condition', 'la condición debe ser un objeto');
  }
  const candidate = condition as Record<string, unknown>;
  if (Array.isArray(candidate['all']) || Array.isArray(candidate['any'])) {
    const branches = (candidate['all'] ?? candidate['any']) as unknown[];
    if (branches.length === 0 || branches.length > MAX_BRANCHES) {
      throw new PolicyError('invalid_condition', 'la rama debe tener entre 1 y 32 condiciones');
    }
    for (const branch of branches) assertCondition(branch, depth + 1);
    return;
  }
  if (candidate['not'] !== undefined) {
    assertCondition(candidate['not'], depth + 1);
    return;
  }
  assertField(candidate['field']);
  const op = candidate['op'];
  if (typeof op !== 'string' || !OPS.includes(op as ComparisonOp)) {
    throw new PolicyError('invalid_operator', 'operador inválido');
  }
  if (op === 'in') {
    if (!Array.isArray(candidate['value']) || candidate['value'].length === 0) {
      throw new PolicyError('invalid_value', 'in requiere una lista no vacía');
    }
    for (const value of candidate['value']) assertPrimitive(value);
    return;
  }
  assertPrimitive(candidate['value']);
}

export function assertActions(actions: unknown): asserts actions is readonly PolicyAction[] {
  if (!Array.isArray(actions) || actions.length === 0 || actions.length > MAX_ACTIONS) {
    throw new PolicyError('invalid_actions', 'se requiere entre 1 y 32 acciones');
  }
  let decisions = 0;
  for (const action of actions) {
    if (typeof action !== 'object' || action === null) {
      throw new PolicyError('invalid_action', 'acción inválida');
    }
    const candidate = action as Record<string, unknown>;
    const type = candidate['type'];
    if (type === 'allow' || type === 'deny') {
      decisions += 1;
      if (candidate['reason'] !== undefined && typeof candidate['reason'] !== 'string') {
        throw new PolicyError('invalid_action', 'reason debe ser texto');
      }
      continue;
    }
    if (type === 'set') {
      assertField(candidate['field']);
      assertPrimitive(candidate['value']);
      continue;
    }
    throw new PolicyError('invalid_action', 'tipo de acción inválido');
  }
  if (decisions > 1) {
    throw new PolicyError('invalid_actions', 'solo se permite una decisión por política');
  }
}

export function validatePolicy(definition: PolicyDefinition): void {
  assertCondition(definition.conditions);
  assertActions(definition.actions);
}

function readPath(context: PolicyContext, path: string): unknown {
  let current: unknown = context;
  for (const segment of path.split('.')) {
    if (typeof current !== 'object' || current === null) return null;
    current = (current as Record<string, unknown>)[segment];
  }
  return current === undefined ? null : current;
}

function compare(op: ComparisonOp, actual: unknown, expected: unknown): boolean {
  if (op === 'eq') return Object.is(actual, expected);
  if (op === 'neq') return !Object.is(actual, expected);
  if (op === 'in') {
    return Array.isArray(expected) && expected.some((value) => Object.is(value, actual));
  }
  if (typeof actual !== 'number' || typeof expected !== 'number') return false;
  switch (op) {
    case 'gt':
      return actual > expected;
    case 'gte':
      return actual >= expected;
    case 'lt':
      return actual < expected;
    case 'lte':
      return actual <= expected;
  }
}

export function evaluateCondition(condition: Condition, context: PolicyContext): boolean {
  if ('all' in condition) return condition.all.every((item) => evaluateCondition(item, context));
  if ('any' in condition) return condition.any.some((item) => evaluateCondition(item, context));
  if ('not' in condition) return !evaluateCondition(condition.not, context);
  return compare(condition.op, readPath(context, condition.field), condition.value);
}

export function evaluatePolicy(
  definition: PolicyDefinition,
  context: PolicyContext,
): PolicyDecision {
  validatePolicy(definition);
  if (!evaluateCondition(definition.conditions, context)) {
    return { matched: false, decision: 'abstain', assignments: {}, reason: null };
  }
  const assignments: Record<string, JsonPrimitive> = {};
  let decision: 'allow' | 'deny' | 'abstain' = 'abstain';
  let reason: string | null = null;
  for (const action of definition.actions) {
    if (action.type === 'set') {
      assignments[action.field] = action.value;
      continue;
    }
    decision = action.type;
    reason = action.reason ?? null;
  }
  return { matched: true, decision, assignments, reason };
}

export interface PolicyEvaluation {
  readonly policyId: string;
  readonly version: number;
  readonly matched: boolean;
  readonly decision: 'allow' | 'deny' | 'abstain';
  readonly assignments: Readonly<Record<string, JsonPrimitive>>;
  readonly reason: string | null;
}

/**
 * Evalúa políticas activas en orden de prioridad descendente. La primera que
 * coincide decide; las demás quedan en la traza como `abstain`.
 */
export function evaluatePolicies(
  policies: readonly {
    policyId: string;
    version: number;
    priority: number;
    definition: PolicyDefinition;
  }[],
  context: PolicyContext,
): readonly PolicyEvaluation[] {
  const ordered = [...policies].sort(
    (a, b) => b.priority - a.priority || a.policyId.localeCompare(b.policyId),
  );
  let decided = false;
  return ordered.map((policy) => {
    const result = evaluatePolicy(policy.definition, context);
    if (decided || !result.matched) {
      return {
        policyId: policy.policyId,
        version: policy.version,
        matched: result.matched,
        decision: decided ? 'abstain' : result.decision,
        assignments: decided ? {} : result.assignments,
        reason: decided ? 'precedida por una política de mayor prioridad' : result.reason,
      };
    }
    if (result.decision !== 'abstain') decided = true;
    return {
      policyId: policy.policyId,
      version: policy.version,
      matched: true,
      decision: result.decision,
      assignments: result.assignments,
      reason: result.reason,
    };
  });
}
