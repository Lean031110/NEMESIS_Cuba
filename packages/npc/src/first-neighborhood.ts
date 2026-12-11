import type { NeedKey, NpcGoal, NpcNeed } from './types.js';
import type { NpcRoutine, NpcRoutineSlot } from './routine.js';

export interface NeighborhoodNpcSeed {
  readonly npcId: string;
  readonly displayName: string;
  readonly homePlaceId: string;
  readonly workPlaceId: string;
  readonly initialPlaceId: string;
  readonly needs: readonly NpcNeed[];
  readonly goals: readonly NpcGoal[];
  readonly routine: NpcRoutine;
  readonly provisions: readonly { readonly productId: string; readonly units: number }[];
  readonly simulationLevel: 'detailed' | 'batch';
  readonly visible: boolean;
}

function slot(
  id: string,
  activity: NpcRoutineSlot['activity'],
  startMinute: number,
  endMinute: number,
  placeId: string,
  label: string,
  durationMinutes: number,
  effects?: NpcRoutineSlot['effects'],
): NpcRoutineSlot {
  return {
    id,
    activity,
    startMinute,
    endMinute,
    placeId,
    label,
    priority: 10,
    durationMinutes,
    ...(effects === undefined ? {} : { effects }),
  };
}

function routine(
  routineId: string,
  homePlaceId: string,
  workPlaceId: string,
  slots: readonly NpcRoutineSlot[],
): NpcRoutine {
  return { routineId, version: 1, timezone: 'America/Havana', homePlaceId, workPlaceId, slots };
}

function goal(id: string, need: NeedKey, weight: number): NpcGoal {
  return { id, need, weight };
}

function needs(energy: number, hunger: number, social: number, purpose: number): NpcNeed[] {
  return [
    { key: 'energy', value: energy, weight: 1 },
    { key: 'hunger', value: hunger, weight: 1.1 },
    { key: 'social', value: social, weight: 0.6 },
    { key: 'safety', value: 82, weight: 0.4 },
    { key: 'purpose', value: purpose, weight: 0.7 },
  ];
}

/**
 * Población ficticia del primer barrio. Todos los registros son TEST_ONLY.
 * Las rutinas cubren las 24 horas para que la simulación tenga una decisión
 * válida a cualquier hora de La Habana.
 */
export const FIRST_NEIGHBORHOOD_NPCS: readonly NeighborhoodNpcSeed[] = Object.freeze([
  Object.freeze({
    npcId: 'npc-marta-bodega',
    displayName: 'Marta',
    homePlaceId: 'casa-de-barrio',
    workPlaceId: 'bodega-la-esquina',
    initialPlaceId: 'casa-de-barrio',
    needs: needs(72, 58, 45, 70),
    goals: [goal('atender-la-bodega', 'purpose', 1)],
    routine: routine('marta-v1', 'casa-de-barrio', 'bodega-la-esquina', [
      slot('marta-despertar', 'wake', 360, 420, 'casa-de-barrio', 'Despertando en casa', 30, {
        energy: 8,
      }),
      slot(
        'marta-bodega-manana',
        'work',
        420,
        780,
        'bodega-la-esquina',
        'Atendiendo la bodega',
        60,
        { purpose: 18, energy: -6 },
      ),
      slot('marta-almuerzo', 'eat', 780, 840, 'mercado-agro', 'Almorzando en el mercado', 30, {
        hunger: 35,
      }),
      slot(
        'marta-bodega-tarde',
        'work',
        840,
        1080,
        'bodega-la-esquina',
        'Reponiendo la bodega',
        60,
        { purpose: 14, energy: -5 },
      ),
      slot(
        'marta-parque',
        'socialize',
        1080,
        1320,
        'parque-central',
        'Conversando en el parque',
        45,
        { social: 18 },
      ),
      slot('marta-descanso', 'rest', 1320, 360, 'casa-de-barrio', 'Descansando en casa', 120, {
        energy: 25,
      }),
    ]),
    provisions: [
      { productId: 'pan', units: 4 },
      { productId: 'arroz', units: 2 },
    ],
    simulationLevel: 'detailed',
    visible: true,
  }),
  Object.freeze({
    npcId: 'npc-ernesto-escuela',
    displayName: 'Ernesto',
    homePlaceId: 'casa-de-barrio',
    workPlaceId: 'escuela-republica',
    initialPlaceId: 'casa-de-barrio',
    needs: needs(65, 52, 38, 82),
    goals: [goal('abrir-la-escuela', 'purpose', 1)],
    routine: routine('ernesto-v1', 'casa-de-barrio', 'escuela-republica', [
      slot('ernesto-preparar', 'prepare', 390, 450, 'casa-de-barrio', 'Preparando clases', 25, {
        purpose: 8,
      }),
      slot('ernesto-clases-manana', 'work', 450, 720, 'escuela-republica', 'Dando clases', 60, {
        purpose: 20,
        energy: -7,
      }),
      slot('ernesto-almuerzo', 'eat', 720, 780, 'mercado-agro', 'Almorzando', 30, { hunger: 35 }),
      slot('ernesto-clases-tarde', 'work', 780, 1020, 'escuela-republica', 'Revisando tareas', 60, {
        purpose: 16,
        energy: -6,
      }),
      slot('ernesto-parque', 'socialize', 1020, 1200, 'parque-central', 'Jugando dominó', 45, {
        social: 20,
      }),
      slot('ernesto-casa', 'return_home', 1200, 1260, 'casa-de-barrio', 'Volviendo a casa', 20, {
        energy: -2,
      }),
      slot('ernesto-descanso', 'rest', 1260, 390, 'casa-de-barrio', 'Durmiendo', 120, {
        energy: 28,
      }),
    ]),
    provisions: [
      { productId: 'pan', units: 3 },
      { productId: 'frijoles', units: 2 },
    ],
    simulationLevel: 'detailed',
    visible: true,
  }),
  Object.freeze({
    npcId: 'npc-yolanda-consultorio',
    displayName: 'Yolanda',
    homePlaceId: 'casa-de-barrio',
    workPlaceId: 'consultorio-28',
    initialPlaceId: 'consultorio-28',
    needs: needs(78, 62, 34, 76),
    goals: [goal('cuidar-el-consultorio', 'purpose', 1)],
    routine: routine('yolanda-v1', 'casa-de-barrio', 'consultorio-28', [
      slot(
        'yolanda-consultorio',
        'work',
        420,
        900,
        'consultorio-28',
        'Atendiendo el consultorio',
        60,
        { purpose: 20, energy: -6 },
      ),
      slot('yolanda-almuerzo', 'eat', 900, 960, 'mercado-agro', 'Almorzando', 30, { hunger: 38 }),
      slot('yolanda-visita', 'visit', 960, 1140, 'casa-de-barrio', 'Visitando a una vecina', 45, {
        social: 14,
      }),
      slot(
        'yolanda-parque',
        'socialize',
        1140,
        1290,
        'parque-central',
        'Paseando por el parque',
        40,
        { social: 12, energy: -3 },
      ),
      slot('yolanda-descanso', 'rest', 1290, 420, 'casa-de-barrio', 'Descansando', 120, {
        energy: 30,
      }),
    ]),
    provisions: [
      { productId: 'pan', units: 2 },
      { productId: 'leche', units: 2 },
    ],
    simulationLevel: 'detailed',
    visible: true,
  }),
  Object.freeze({
    npcId: 'npc-nena-parque',
    displayName: 'Nena',
    homePlaceId: 'casa-de-barrio',
    workPlaceId: 'parque-central',
    initialPlaceId: 'parque-central',
    needs: needs(58, 44, 72, 35),
    goals: [goal('conversar-con-vecinos', 'social', 1)],
    routine: routine('nena-v1', 'casa-de-barrio', 'parque-central', [
      slot('nena-parque-manana', 'socialize', 360, 540, 'parque-central', 'Tomando el fresco', 50, {
        social: 20,
      }),
      slot('nena-desayuno', 'eat', 540, 600, 'bodega-la-esquina', 'Desayunando', 30, {
        hunger: 35,
      }),
      slot('nena-casa', 'rest', 600, 840, 'casa-de-barrio', 'Descansando en casa', 90, {
        energy: 22,
      }),
      slot(
        'nena-parque-tarde',
        'socialize',
        840,
        1080,
        'parque-central',
        'Comentando el barrio',
        50,
        { social: 18 },
      ),
      slot('nena-casa-noche', 'visit', 1080, 1260, 'casa-de-barrio', 'Viendo la novela', 45, {
        social: 8,
      }),
      slot('nena-descanso', 'rest', 1260, 360, 'casa-de-barrio', 'Durmiendo', 120, { energy: 26 }),
    ]),
    provisions: [
      { productId: 'pan', units: 2 },
      { productId: 'café', units: 3 },
    ],
    simulationLevel: 'detailed',
    visible: true,
  }),
  Object.freeze({
    npcId: 'npc-pablo-musico',
    displayName: 'Pablo',
    homePlaceId: 'casa-de-barrio',
    workPlaceId: 'casa-de-barrio',
    initialPlaceId: 'casa-de-barrio',
    needs: needs(48, 50, 68, 40),
    goals: [goal('ensayar', 'purpose', 0.8)],
    routine: routine('pablo-v1', 'casa-de-barrio', 'casa-de-barrio', [
      slot('pablo-ensayo', 'prepare', 540, 720, 'casa-de-barrio', 'Ensayando guitarra', 45, {
        purpose: 15,
        energy: -4,
      }),
      slot('pablo-almuerzo', 'eat', 720, 780, 'mercado-agro', 'Almorzando', 30, { hunger: 35 }),
      slot('pablo-parque', 'socialize', 780, 1080, 'parque-central', 'Tocando en el parque', 50, {
        social: 20,
        purpose: 8,
      }),
      slot(
        'pablo-casa-barrio',
        'socialize',
        1080,
        1380,
        'casa-de-barrio',
        'Conversando en la casa de barrio',
        50,
        { social: 15 },
      ),
      slot('pablo-descanso', 'rest', 1380, 540, 'casa-de-barrio', 'Descansando', 120, {
        energy: 27,
      }),
    ]),
    provisions: [
      { productId: 'pan', units: 2 },
      { productId: 'café', units: 2 },
    ],
    simulationLevel: 'detailed',
    visible: true,
  }),
  Object.freeze({
    npcId: 'npc-lucia-estudiante',
    displayName: 'Lucía',
    homePlaceId: 'casa-de-barrio',
    workPlaceId: 'escuela-republica',
    initialPlaceId: 'casa-de-barrio',
    needs: needs(80, 66, 52, 64),
    goals: [goal('estudiar', 'purpose', 1)],
    routine: routine('lucia-v1', 'casa-de-barrio', 'escuela-republica', [
      slot('lucia-preparar', 'prepare', 390, 450, 'casa-de-barrio', 'Preparando la mochila', 25, {
        purpose: 6,
      }),
      slot('lucia-clases-manana', 'work', 450, 720, 'escuela-republica', 'En clases', 60, {
        purpose: 20,
        energy: -6,
      }),
      slot('lucia-almuerzo', 'eat', 720, 780, 'mercado-agro', 'Almorzando', 30, { hunger: 35 }),
      slot('lucia-clases-tarde', 'work', 780, 960, 'escuela-republica', 'Estudiando', 60, {
        purpose: 16,
        energy: -5,
      }),
      slot('lucia-parque', 'socialize', 960, 1140, 'parque-central', 'Con sus amistades', 45, {
        social: 22,
      }),
      slot('lucia-casa', 'return_home', 1140, 1200, 'casa-de-barrio', 'Volviendo a casa', 20),
      slot('lucia-descanso', 'rest', 1200, 390, 'casa-de-barrio', 'Durmiendo', 120, { energy: 28 }),
    ]),
    provisions: [
      { productId: 'pan', units: 3 },
      { productId: 'leche', units: 2 },
    ],
    simulationLevel: 'detailed',
    visible: true,
  }),
]);
