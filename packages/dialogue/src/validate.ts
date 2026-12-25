/**
 * Validación estricta de paquetes de diálogo.
 *
 * Rechaza campos desconocidos, condiciones no registradas, placeholders fuera
 * de la lista permitida, acciones privilegiadas y referencias rotas. Un paquete
 * inválido no llega al motor.
 */
import { normalizeText } from './normalize.js';
import type {
  DialogueCommandName,
  DialogueCondition,
  DialogueIntentDefinition,
  DialogueNode,
  DialoguePack,
  DialogueVariant,
  NpcActivityKind,
  NpcPersonalityTrait,
  RelationshipField,
} from './types.js';

const ALLOWED_COMMANDS: readonly DialogueCommandName[] = Object.freeze([
  'place.open_app',
  'mission.open',
  'social.open_profile',
  'dialogue.topic',
]);

const FORBIDDEN_COMMAND_PREFIXES = Object.freeze([
  'admin.',
  'ledger.',
  'policy.',
  'treasury.',
  'grant.',
  'economy.',
]);

export const PLACEHOLDERS = Object.freeze([
  'npc.name',
  'player.name',
  'place.name',
  'npc.schedule',
  'npc.activity_label',
  'weather.summary',
  'event.summary',
  'economy.price_summary',
  'help.article.title',
  'help.article.route',
] as const);

const TRAITS: readonly NpcPersonalityTrait[] = Object.freeze([
  'formal',
  'campechana',
  'reservada',
  'habladora',
  'practica',
  'cuidadosa',
  'juguetona',
  'seria',
  'musical',
  'estudiosa',
  'servicial',
]);

const ACTIVITIES: readonly NpcActivityKind[] = Object.freeze([
  'idle',
  'waking',
  'preparing',
  'commuting',
  'working',
  'eating',
  'visiting',
  'socializing',
  'returning',
  'resting',
]);

const RELATIONSHIP_FIELDS: readonly RelationshipField[] = Object.freeze([
  'familiarity',
  'trust',
  'affinity',
  'conflict',
  'meetings',
]);

const CONDITION_KEYS: Readonly<Record<DialogueCondition['kind'], readonly string[]>> =
  Object.freeze({
    npc_on_shift: ['kind'],
    npc_off_shift: ['kind'],
    npc_at_place: ['kind', 'placeId'],
    npc_trait: ['kind', 'trait'],
    npc_activity: ['kind', 'activities'],
    hour_between: ['kind', 'from', 'to'],
    relationship: ['kind', 'field', 'min', 'max'],
    first_meeting: ['kind'],
    returning_player: ['kind'],
    known_player: ['kind'],
    stock: ['kind', 'states'],
    recent_delivery: ['kind'],
    no_recent_delivery: ['kind'],
    has_prices: ['kind'],
    has_shortage: ['kind'],
    work_vacancies: ['kind', 'min'],
    known_event: ['kind', 'topic'],
    recent_intent: ['kind', 'intentId', 'withinTurns'],
    not_recent_intent: ['kind', 'intentId', 'withinTurns'],
    remembered: ['kind', 'flag'],
    not_remembered: ['kind', 'flag'],
    open_topic: ['kind', 'topic'],
    weather: ['kind', 'conditions'],
  });

const MAX_TEXT_LENGTH = 420;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
  issues: string[],
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) issues.push(`${path}: campo desconocido "${key}"`);
  }
}

function checkPattern(value: unknown, path: string, issues: string[], maxLength = 80): void {
  if (typeof value !== 'string') {
    issues.push(`${path}: debe ser texto`);
    return;
  }
  const normalized = normalizeText(value);
  if (normalized.length < 2) issues.push(`${path}: patrón demasiado corto`);
  if (value.length > maxLength) issues.push(`${path}: texto excede ${maxLength} caracteres`);
  if (/[<>{}$`]/.test(value)) issues.push(`${path}: contiene caracteres no permitidos`);
}

function checkCondition(
  value: unknown,
  path: string,
  issues: string[],
  knownIntents: ReadonlySet<string> | null,
): void {
  if (!isPlainObject(value)) {
    issues.push(`${path}: la condición debe ser un objeto`);
    return;
  }
  const kind = value['kind'];
  if (typeof kind !== 'string' || !(kind in CONDITION_KEYS)) {
    issues.push(`${path}: condición desconocida "${String(kind)}"`);
    return;
  }
  const conditionKind = kind as DialogueCondition['kind'];
  checkKeys(value, CONDITION_KEYS[conditionKind], path, issues);
  switch (conditionKind) {
    case 'npc_at_place':
      if (typeof value['placeId'] !== 'string' || value['placeId'].length === 0) {
        issues.push(`${path}.placeId: obligatorio`);
      }
      break;
    case 'npc_trait':
      if (!TRAITS.includes(value['trait'] as NpcPersonalityTrait)) {
        issues.push(`${path}.trait: rasgo no registrado`);
      }
      break;
    case 'npc_activity': {
      const activities = value['activities'];
      if (
        !Array.isArray(activities) ||
        activities.length === 0 ||
        activities.some((item) => !ACTIVITIES.includes(item as NpcActivityKind))
      ) {
        issues.push(`${path}.activities: lista de actividades no registrada`);
      }
      break;
    }
    case 'hour_between': {
      const from = value['from'];
      const to = value['to'];
      if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        (from as number) < 0 ||
        (from as number) > 23 ||
        (to as number) < 0 ||
        (to as number) > 23
      ) {
        issues.push(`${path}: horas deben ser enteras entre 0 y 23`);
      }
      break;
    }
    case 'relationship': {
      if (!RELATIONSHIP_FIELDS.includes(value['field'] as RelationshipField)) {
        issues.push(`${path}.field: campo de relación no registrado`);
      }
      for (const bound of ['min', 'max'] as const) {
        const candidate = value[bound];
        if (
          candidate !== undefined &&
          (typeof candidate !== 'number' || !Number.isFinite(candidate))
        ) {
          issues.push(`${path}.${bound}: debe ser numérico`);
        }
      }
      break;
    }
    case 'stock': {
      const states = value['states'];
      const allowed = ['unknown', 'empty', 'scarce', 'available', 'abundant'];
      if (
        !Array.isArray(states) ||
        states.length === 0 ||
        states.some((state) => !allowed.includes(String(state)))
      ) {
        issues.push(`${path}.states: señal de stock no registrada`);
      }
      break;
    }
    case 'work_vacancies':
      if (!Number.isInteger(value['min']) || (value['min'] as number) < 0) {
        issues.push(`${path}.min: entero no negativo`);
      }
      break;
    case 'known_event':
    case 'open_topic':
      if (typeof value['topic'] !== 'string' || value['topic'].length === 0) {
        issues.push(`${path}.topic: obligatorio`);
      }
      break;
    case 'recent_intent':
    case 'not_recent_intent':
      if (
        typeof value['intentId'] !== 'string' ||
        (knownIntents !== null && !knownIntents.has(value['intentId']))
      ) {
        issues.push(`${path}.intentId: intención no declarada`);
      }
      if (!Number.isInteger(value['withinTurns']) || (value['withinTurns'] as number) < 1) {
        issues.push(`${path}.withinTurns: entero >= 1`);
      }
      break;
    case 'remembered':
    case 'not_remembered':
      if (typeof value['flag'] !== 'string' || value['flag'].length === 0) {
        issues.push(`${path}.flag: obligatorio`);
      }
      break;
    case 'weather': {
      const conditions = value['conditions'];
      if (!Array.isArray(conditions) || conditions.length === 0) {
        issues.push(`${path}.conditions: lista no vacía obligatoria`);
      }
      break;
    }
    case 'npc_on_shift':
    case 'npc_off_shift':
    case 'first_meeting':
    case 'returning_player':
    case 'known_player':
    case 'recent_delivery':
    case 'no_recent_delivery':
    case 'has_prices':
    case 'has_shortage':
      break;
  }
}

function checkConditions(
  values: readonly unknown[] | undefined,
  path: string,
  issues: string[],
  knownIntents: ReadonlySet<string> | null,
): void {
  if (values === undefined) return;
  if (!Array.isArray(values)) {
    issues.push(`${path}: debe ser una lista`);
    return;
  }
  values.forEach((condition, index) =>
    checkCondition(condition, `${path}[${index}]`, issues, knownIntents),
  );
}

function placeholdersIn(text: string): string[] {
  const found: string[] = [];
  const regex = /\{\{([^}]+)\}\}/g;
  let match = regex.exec(text);
  while (match !== null) {
    found.push(match[1]?.trim() ?? '');
    match = regex.exec(text);
  }
  return found;
}

function checkOption(
  value: unknown,
  path: string,
  issues: string[],
  intentIds: ReadonlySet<string> | null,
  nodeIds: ReadonlySet<string> | null,
): void {
  if (!isPlainObject(value)) {
    issues.push(`${path}: la opción debe ser un objeto`);
    return;
  }
  checkKeys(value, ['id', 'label', 'intentId', 'nodeId', 'command'], path, issues);
  if (typeof value['id'] !== 'string' || !/^[a-z0-9][a-z0-9_.:-]{1,63}$/.test(value['id'])) {
    issues.push(`${path}.id: identificador inválido`);
  }
  if (
    typeof value['label'] !== 'string' ||
    value['label'].length < 2 ||
    value['label'].length > 80
  ) {
    issues.push(`${path}.label: longitud inválida`);
  }
  const intentId = value['intentId'];
  const nodeId = value['nodeId'];
  if (
    intentId !== undefined &&
    (typeof intentId !== 'string' || (intentIds !== null && !intentIds.has(intentId)))
  ) {
    issues.push(`${path}.intentId: intención no declarada`);
  }
  if (
    nodeId !== undefined &&
    (typeof nodeId !== 'string' || (nodeIds !== null && !nodeIds.has(nodeId)))
  ) {
    issues.push(`${path}.nodeId: nodo no declarado`);
  }
  if (intentId === undefined && nodeId === undefined && value['command'] === undefined) {
    issues.push(`${path}: la opción necesita intención, nodo o comando`);
  }
  const command = value['command'];
  if (command !== undefined) {
    if (!isPlainObject(command)) {
      issues.push(`${path}.command: debe ser objeto`);
      return;
    }
    checkKeys(command, ['name', 'params'], `${path}.command`, issues);
    const name = command['name'];
    if (typeof name !== 'string' || !ALLOWED_COMMANDS.includes(name as DialogueCommandName)) {
      issues.push(`${path}.command.name: comando no permitido "${String(name)}"`);
    } else if (FORBIDDEN_COMMAND_PREFIXES.some((prefix) => name.startsWith(prefix))) {
      issues.push(`${path}.command.name: comando privilegiado rechazado`);
    }
    const params = command['params'];
    if (params !== undefined) {
      if (!isPlainObject(params)) {
        issues.push(`${path}.command.params: debe ser objeto`);
      } else {
        for (const [key, param] of Object.entries(params)) {
          if (!/^[a-z][a-zA-Z0-9_]{0,31}$/.test(key)) {
            issues.push(`${path}.command.params.${key}: nombre inválido`);
          }
          if (
            typeof param !== 'string' &&
            typeof param !== 'number' &&
            typeof param !== 'boolean'
          ) {
            issues.push(`${path}.command.params.${key}: valor no primitivo`);
          }
          if (typeof param === 'string' && param.length > 80) {
            issues.push(`${path}.command.params.${key}: texto demasiado largo`);
          }
        }
      }
    }
  }
}

function checkVariant(
  value: unknown,
  path: string,
  issues: string[],
  intentIds: ReadonlySet<string> | null,
  nodeIds: ReadonlySet<string> | null,
): void {
  if (!isPlainObject(value)) {
    issues.push(`${path}: la variante debe ser un objeto`);
    return;
  }
  checkKeys(
    value,
    ['id', 'text', 'when', 'priority', 'options', 'flags', 'bindings'],
    path,
    issues,
  );
  if (typeof value['id'] !== 'string' || !/^[a-z0-9][a-z0-9_.:-]{1,95}$/.test(value['id'])) {
    issues.push(`${path}.id: identificador inválido`);
  }
  const text = value['text'];
  if (typeof text !== 'string' || text.trim().length < 2) {
    issues.push(`${path}.text: obligatorio`);
  } else {
    if (text.length > MAX_TEXT_LENGTH) issues.push(`${path}.text: excede ${MAX_TEXT_LENGTH}`);
    for (const placeholder of placeholdersIn(text)) {
      if (!PLACEHOLDERS.includes(placeholder as (typeof PLACEHOLDERS)[number])) {
        issues.push(`${path}.text: placeholder no permitido "{{${placeholder}}}"`);
      }
    }
  }
  const priority = value['priority'];
  if (priority !== undefined && (typeof priority !== 'number' || priority < 0 || priority > 100)) {
    issues.push(`${path}.priority: debe estar entre 0 y 100`);
  }
  checkConditions(
    value['when'] as readonly unknown[] | undefined,
    `${path}.when`,
    issues,
    intentIds,
  );
  const flags = value['flags'];
  if (flags !== undefined) {
    if (!Array.isArray(flags)) issues.push(`${path}.flags: debe ser lista`);
    else {
      for (const flag of flags) {
        if (typeof flag !== 'string' || !/^[a-z0-9][a-z0-9_.:-]{1,63}$/.test(flag)) {
          issues.push(`${path}.flags: bandera inválida`);
        }
      }
    }
  }
  const bindings = value['bindings'];
  if (bindings !== undefined) {
    if (!isPlainObject(bindings)) issues.push(`${path}.bindings: debe ser objeto`);
    else {
      checkKeys(bindings, ['eventTopic', 'helpArticleId'], `${path}.bindings`, issues);
      for (const key of ['eventTopic', 'helpArticleId'] as const) {
        if (bindings[key] !== undefined && typeof bindings[key] !== 'string') {
          issues.push(`${path}.bindings.${key}: debe ser texto`);
        }
      }
    }
  }
  if (typeof text === 'string') {
    if (
      text.includes('{{economy.price_summary}}') &&
      !(value['when'] as readonly { kind?: unknown }[] | undefined)?.some(
        (condition) => condition.kind === 'has_prices',
      )
    ) {
      issues.push(`${path}: usa precios sin condición has_prices`);
    }
    if (
      text.includes('{{event.summary}}') &&
      (bindings as Record<string, unknown> | undefined)?.['eventTopic'] === undefined
    ) {
      issues.push(`${path}: usa {{event.summary}} sin bindings.eventTopic`);
    }
    if (
      (text.includes('{{help.article.title}}') || text.includes('{{help.article.route}}')) &&
      (bindings as Record<string, unknown> | undefined)?.['helpArticleId'] === undefined
    ) {
      issues.push(`${path}: usa artículo de ayuda sin bindings.helpArticleId`);
    }
  }
  const options = value['options'];
  if (options !== undefined) {
    if (!Array.isArray(options)) issues.push(`${path}.options: debe ser lista`);
    else {
      const seen = new Set<string>();
      options.forEach((option, index) => {
        checkOption(option, `${path}.options[${index}]`, issues, intentIds, nodeIds);
        const id = (option as { id?: unknown }).id;
        if (typeof id === 'string') {
          if (seen.has(id)) issues.push(`${path}.options: id repetido "${id}"`);
          seen.add(id);
        }
      });
    }
  }
}

function checkIntent(
  value: unknown,
  path: string,
  issues: string[],
  intentIds: ReadonlySet<string> | null,
): void {
  if (!isPlainObject(value)) {
    issues.push(`${path}: la intención debe ser un objeto`);
    return;
  }
  checkKeys(
    value,
    ['id', 'label', 'topic', 'patterns', 'keywords', 'negativePatterns', 'requires', 'priority'],
    path,
    issues,
  );
  if (typeof value['id'] !== 'string' || !/^[a-z0-9][a-z0-9_.:-]{1,63}$/.test(value['id'])) {
    issues.push(`${path}.id: identificador inválido`);
  }
  if (
    typeof value['label'] !== 'string' ||
    value['label'].length < 2 ||
    value['label'].length > 80
  ) {
    issues.push(`${path}.label: longitud inválida`);
  }
  if (typeof value['topic'] !== 'string' || !/^[a-z0-9][a-z0-9_.:-]{1,63}$/.test(value['topic'])) {
    issues.push(`${path}.topic: inválido`);
  }
  const patterns = value['patterns'];
  if (!Array.isArray(patterns) || patterns.length === 0) {
    issues.push(`${path}.patterns: al menos un patrón`);
  } else {
    const seen = new Set<string>();
    patterns.forEach((pattern, index) => {
      checkPattern(pattern, `${path}.patterns[${index}]`, issues);
      if (typeof pattern === 'string') {
        const key = normalizeText(pattern);
        if (seen.has(key)) issues.push(`${path}.patterns: patrón repetido "${pattern}"`);
        seen.add(key);
      }
    });
  }
  for (const list of ['keywords', 'negativePatterns'] as const) {
    const items = value[list];
    if (items === undefined) continue;
    if (!Array.isArray(items)) {
      issues.push(`${path}.${list}: debe ser lista`);
      continue;
    }
    items.forEach((item, index) => checkPattern(item, `${path}.${list}[${index}]`, issues));
  }
  checkConditions(
    value['requires'] as readonly unknown[] | undefined,
    `${path}.requires`,
    issues,
    intentIds,
  );
  const priority = value['priority'];
  if (priority !== undefined && (typeof priority !== 'number' || priority < 0 || priority > 100)) {
    issues.push(`${path}.priority: entre 0 y 100`);
  }
}

function checkNode(
  value: unknown,
  path: string,
  issues: string[],
  intentIds: ReadonlySet<string> | null,
  nodeIds: ReadonlySet<string> | null,
): void {
  if (!isPlainObject(value)) {
    issues.push(`${path}: el nodo debe ser un objeto`);
    return;
  }
  checkKeys(
    value,
    ['id', 'intentId', 'topic', 'when', 'variants', 'fallbackText', 'cooldownTurns'],
    path,
    issues,
  );
  if (typeof value['id'] !== 'string' || !/^[a-z0-9][a-z0-9_.:-]{1,95}$/.test(value['id'])) {
    issues.push(`${path}.id: identificador inválido`);
  }
  if (
    typeof value['intentId'] !== 'string' ||
    (intentIds !== null && !intentIds.has(value['intentId']))
  ) {
    issues.push(`${path}.intentId: intención no declarada`);
  }
  if (typeof value['topic'] !== 'string' || value['topic'].length === 0) {
    issues.push(`${path}.topic: obligatorio`);
  }
  checkConditions(
    value['when'] as readonly unknown[] | undefined,
    `${path}.when`,
    issues,
    intentIds,
  );
  const variants = value['variants'];
  if (!Array.isArray(variants) || variants.length === 0) {
    issues.push(`${path}.variants: al menos una variante`);
  } else {
    const seen = new Set<string>();
    variants.forEach((variant, index) => {
      checkVariant(variant, `${path}.variants[${index}]`, issues, intentIds, nodeIds);
      const id = (variant as { id?: unknown }).id;
      if (typeof id === 'string') {
        if (seen.has(id)) issues.push(`${path}.variants: id repetido "${id}"`);
        seen.add(id);
      }
    });
  }
  const fallbackText = value['fallbackText'];
  if (
    fallbackText !== undefined &&
    (typeof fallbackText !== 'string' || fallbackText.length > MAX_TEXT_LENGTH)
  ) {
    issues.push(`${path}.fallbackText: texto inválido`);
  }
  const cooldown = value['cooldownTurns'];
  if (
    cooldown !== undefined &&
    (!Number.isInteger(cooldown) || (cooldown as number) < 0 || (cooldown as number) > 20)
  ) {
    issues.push(`${path}.cooldownTurns: entero entre 0 y 20`);
  }
}

export function validatePack(pack: unknown): string[] {
  const issues: string[] = [];
  if (!isPlainObject(pack)) return ['paquete: debe ser un objeto'];
  checkKeys(
    pack,
    [
      'packId',
      'version',
      'locale',
      'npcId',
      'author',
      'editor',
      'reviewStatus',
      'intents',
      'nodes',
      'fallback',
    ],
    'paquete',
    issues,
  );
  if (typeof pack['packId'] !== 'string' || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(pack['packId'])) {
    issues.push('paquete.packId: inválido');
  }
  if (!Number.isInteger(pack['version']) || (pack['version'] as number) < 1) {
    issues.push('paquete.version: entero >= 1');
  }
  if (pack['locale'] !== 'es-CU') issues.push('paquete.locale: solo es-CU');
  if (
    pack['npcId'] !== undefined &&
    (typeof pack['npcId'] !== 'string' || pack['npcId'].length === 0)
  ) {
    issues.push('paquete.npcId: inválido');
  }
  for (const field of ['author', 'editor'] as const) {
    if (typeof pack[field] !== 'string' || (pack[field] as string).length < 2) {
      issues.push(`paquete.${field}: obligatorio`);
    }
  }
  if (pack['reviewStatus'] !== 'draft' && pack['reviewStatus'] !== 'reviewed') {
    issues.push('paquete.reviewStatus: inválido');
  }

  const intents = pack['intents'];
  const nodes = pack['nodes'];
  const isNpcContentPack = pack['npcId'] !== undefined;
  if (!Array.isArray(intents) || (!isNpcContentPack && intents.length === 0)) {
    issues.push('paquete.intents: al menos una intención en un paquete base');
  }
  if (!Array.isArray(nodes) || nodes.length === 0) {
    issues.push('paquete.nodes: al menos un nodo');
  }

  const intentIds = new Set<string>();
  if (Array.isArray(intents)) {
    for (const intent of intents) {
      if (isPlainObject(intent) && typeof intent['id'] === 'string') {
        if (intentIds.has(intent['id'])) issues.push(`intención repetida "${intent['id']}"`);
        intentIds.add(intent['id']);
      }
    }
  }
  const nodeIds = new Set<string>();
  if (Array.isArray(nodes)) {
    for (const node of nodes) {
      if (isPlainObject(node) && typeof node['id'] === 'string') {
        if (nodeIds.has(node['id'])) issues.push(`nodo repetido "${node['id']}"`);
        nodeIds.add(node['id']);
      }
    }
  }

  if (Array.isArray(intents)) {
    intents.forEach((intent, index) => checkIntent(intent, `intents[${index}]`, issues, null));
  }
  if (Array.isArray(nodes)) {
    nodes.forEach((node, index) => checkNode(node, `nodes[${index}]`, issues, null, null));
  }

  const fallback = pack['fallback'];
  if (!isPlainObject(fallback)) {
    issues.push('paquete.fallback: obligatorio');
  } else {
    checkKeys(fallback, ['id', 'text', 'options'], 'fallback', issues);
    if (typeof fallback['id'] !== 'string' || fallback['id'].length < 2) {
      issues.push('fallback.id: inválido');
    }
    if (
      typeof fallback['text'] !== 'string' ||
      fallback['text'].length < 2 ||
      fallback['text'].length > MAX_TEXT_LENGTH
    ) {
      issues.push('fallback.text: inválido');
    }
    const options = fallback['options'];
    if (options !== undefined) {
      if (!Array.isArray(options)) issues.push('fallback.options: debe ser lista');
      else {
        options.forEach((option, index) =>
          checkOption(option, `fallback.options[${index}]`, issues, null, null),
        );
      }
    }
  }

  return issues;
}

export function assertValidPack(pack: DialoguePack): void {
  const issues = validatePack(pack);
  if (issues.length > 0) {
    throw new Error(`paquete de diálogo inválido (${pack.packId}):\n${issues.join('\n')}`);
  }
}

export function variantText(variant: DialogueVariant): string {
  return variant.text;
}

export function nodeVariantIds(node: DialogueNode): string[] {
  return node.variants.map((variant) => variant.id);
}

export function intentDefinitionKey(intent: DialogueIntentDefinition): string {
  return `${intent.id}|${intent.topic}|${intent.label}`;
}
