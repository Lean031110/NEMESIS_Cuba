/**
 * Catálogo administrativo de Cuba, generado desde
 * tools/world-content (PR #43) y validado contra la fuente ONEI.
 * No editar a mano: regenerar con el exportador territorial.
 */
import type { TerritoryClientBundle } from '../types.js';

export const TERRITORY_DATA: TerritoryClientBundle = {
  format: 'nemesis.territory-client/1',
  catalogId: 'cuba-administrative',
  catalogRole: 'reference',
  contentVersion: '1.0.0',
  contentHash: 'f2b59924b1afaf87bd1e3165e287b853419b51a2824d51060996fb3574301547',
  contractVersion: '2.0.0',
  schemaVersion: 2,
  source: {
    id: 'src-onei-dpa',
    title: 'Cuba. División Político-Administrativa (DPA)',
    publisher: 'Oficina Nacional de Estadística e Información (ONEI), República de Cuba',
    url: 'https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF',
    accessDate: '2026-12-08',
  },
  notice:
    'Referencia administrativa: nombres, códigos y jerarquía. No contiene geometría, límites, barrios ni escenas. Estar registrado no significa ser jugable.',
  counts: {
    records: 184,
    provinces: 15,
    municipalities: 167,
    specialMunicipalities: 1,
    municipalitiesIncludingSpecial: 168,
    firstLevel: 16,
  },
  territories: [
    {
      id: 'cu',
      type: 'country',
      name: 'Cuba',
      parentId: null,
      administrativeCode: null,
      description:
        'Nodo raíz de la referencia territorial administrativa de Cuba. No es un mapa ni contiene geometría.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio',
      type: 'province',
      name: 'Pinar del Río',
      parentId: 'cu',
      administrativeCode: '21',
      description:
        'Unidad territorial administrativa de referencia: Pinar del Río. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa',
      type: 'province',
      name: 'Artemisa',
      parentId: 'cu',
      administrativeCode: '22',
      description:
        'Unidad territorial administrativa de referencia: Artemisa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana',
      type: 'province',
      name: 'La Habana',
      parentId: 'cu',
      administrativeCode: '23',
      description:
        'Unidad territorial administrativa de referencia: La Habana. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque',
      type: 'province',
      name: 'Mayabeque',
      parentId: 'cu',
      administrativeCode: '24',
      description:
        'Unidad territorial administrativa de referencia: Mayabeque. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas',
      type: 'province',
      name: 'Matanzas',
      parentId: 'cu',
      administrativeCode: '25',
      description:
        'Unidad territorial administrativa de referencia: Matanzas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara',
      type: 'province',
      name: 'Villa Clara',
      parentId: 'cu',
      administrativeCode: '26',
      description:
        'Unidad territorial administrativa de referencia: Villa Clara. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos',
      type: 'province',
      name: 'Cienfuegos',
      parentId: 'cu',
      administrativeCode: '27',
      description:
        'Unidad territorial administrativa de referencia: Cienfuegos. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus',
      type: 'province',
      name: 'Sancti Spíritus',
      parentId: 'cu',
      administrativeCode: '28',
      description:
        'Unidad territorial administrativa de referencia: Sancti Spíritus. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila',
      type: 'province',
      name: 'Ciego de Ávila',
      parentId: 'cu',
      administrativeCode: '29',
      description:
        'Unidad territorial administrativa de referencia: Ciego de Ávila. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey',
      type: 'province',
      name: 'Camagüey',
      parentId: 'cu',
      administrativeCode: '30',
      description:
        'Unidad territorial administrativa de referencia: Camagüey. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas',
      type: 'province',
      name: 'Las Tunas',
      parentId: 'cu',
      administrativeCode: '31',
      description:
        'Unidad territorial administrativa de referencia: Las Tunas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin',
      type: 'province',
      name: 'Holguín',
      parentId: 'cu',
      administrativeCode: '32',
      description:
        'Unidad territorial administrativa de referencia: Holguín. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma',
      type: 'province',
      name: 'Granma',
      parentId: 'cu',
      administrativeCode: '33',
      description:
        'Unidad territorial administrativa de referencia: Granma. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba',
      type: 'province',
      name: 'Santiago de Cuba',
      parentId: 'cu',
      administrativeCode: '34',
      description:
        'Unidad territorial administrativa de referencia: Santiago de Cuba. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo',
      type: 'province',
      name: 'Guantánamo',
      parentId: 'cu',
      administrativeCode: '35',
      description:
        'Unidad territorial administrativa de referencia: Guantánamo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-isla-de-la-juventud',
      type: 'special-municipality',
      name: 'Isla de la Juventud',
      parentId: 'cu',
      administrativeCode: '4001',
      description:
        'Unidad territorial administrativa de referencia: Isla de la Juventud. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-sandino',
      type: 'municipality',
      name: 'Sandino',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2101',
      description:
        'Unidad territorial administrativa de referencia: Sandino. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-mantua',
      type: 'municipality',
      name: 'Mantua',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2102',
      description:
        'Unidad territorial administrativa de referencia: Mantua. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-minas-de-matahambre',
      type: 'municipality',
      name: 'Minas de Matahambre',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2103',
      description:
        'Unidad territorial administrativa de referencia: Minas de Matahambre. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-vinales',
      type: 'municipality',
      name: 'Viñales',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2104',
      description:
        'Unidad territorial administrativa de referencia: Viñales. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-la-palma',
      type: 'municipality',
      name: 'La Palma',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2105',
      description:
        'Unidad territorial administrativa de referencia: La Palma. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-los-palacios',
      type: 'municipality',
      name: 'Los Palacios',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2106',
      description:
        'Unidad territorial administrativa de referencia: Los Palacios. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-consolacion-del-sur',
      type: 'municipality',
      name: 'Consolación del Sur',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2107',
      description:
        'Unidad territorial administrativa de referencia: Consolación del Sur. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-pinar-del-rio',
      type: 'municipality',
      name: 'Pinar del Río',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2108',
      description:
        'Unidad territorial administrativa de referencia: Pinar del Río. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-san-luis',
      type: 'municipality',
      name: 'San Luis',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2109',
      description:
        'Unidad territorial administrativa de referencia: San Luis. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-san-juan-y-martinez',
      type: 'municipality',
      name: 'San Juan y Martínez',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2110',
      description:
        'Unidad territorial administrativa de referencia: San Juan y Martínez. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-pinar-del-rio-guane',
      type: 'municipality',
      name: 'Guane',
      parentId: 'cu-pinar-del-rio',
      administrativeCode: '2111',
      description:
        'Unidad territorial administrativa de referencia: Guane. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-bahia-honda',
      type: 'municipality',
      name: 'Bahía Honda',
      parentId: 'cu-artemisa',
      administrativeCode: '2201',
      description:
        'Unidad territorial administrativa de referencia: Bahía Honda. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-mariel',
      type: 'municipality',
      name: 'Mariel',
      parentId: 'cu-artemisa',
      administrativeCode: '2202',
      description:
        'Unidad territorial administrativa de referencia: Mariel. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-guanajay',
      type: 'municipality',
      name: 'Guanajay',
      parentId: 'cu-artemisa',
      administrativeCode: '2203',
      description:
        'Unidad territorial administrativa de referencia: Guanajay. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-caimito',
      type: 'municipality',
      name: 'Caimito',
      parentId: 'cu-artemisa',
      administrativeCode: '2204',
      description:
        'Unidad territorial administrativa de referencia: Caimito. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-bauta',
      type: 'municipality',
      name: 'Bauta',
      parentId: 'cu-artemisa',
      administrativeCode: '2205',
      description:
        'Unidad territorial administrativa de referencia: Bauta. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-san-antonio-de-los-banos',
      type: 'municipality',
      name: 'San Antonio de los Baños',
      parentId: 'cu-artemisa',
      administrativeCode: '2206',
      description:
        'Unidad territorial administrativa de referencia: San Antonio de los Baños. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-guira-de-melena',
      type: 'municipality',
      name: 'Güira de Melena',
      parentId: 'cu-artemisa',
      administrativeCode: '2207',
      description:
        'Unidad territorial administrativa de referencia: Güira de Melena. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-alquizar',
      type: 'municipality',
      name: 'Alquízar',
      parentId: 'cu-artemisa',
      administrativeCode: '2208',
      description:
        'Unidad territorial administrativa de referencia: Alquízar. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-artemisa',
      type: 'municipality',
      name: 'Artemisa',
      parentId: 'cu-artemisa',
      administrativeCode: '2209',
      description:
        'Unidad territorial administrativa de referencia: Artemisa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-candelaria',
      type: 'municipality',
      name: 'Candelaria',
      parentId: 'cu-artemisa',
      administrativeCode: '2210',
      description:
        'Unidad territorial administrativa de referencia: Candelaria. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-artemisa-san-cristobal',
      type: 'municipality',
      name: 'San Cristóbal',
      parentId: 'cu-artemisa',
      administrativeCode: '2211',
      description:
        'Unidad territorial administrativa de referencia: San Cristóbal. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-playa',
      type: 'municipality',
      name: 'Playa',
      parentId: 'cu-la-habana',
      administrativeCode: '2301',
      description:
        'Unidad territorial administrativa de referencia: Playa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-plaza-de-la-revolucion',
      type: 'municipality',
      name: 'Plaza de la Revolución',
      parentId: 'cu-la-habana',
      administrativeCode: '2302',
      description:
        'Unidad territorial administrativa de referencia: Plaza de la Revolución. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-centro-habana',
      type: 'municipality',
      name: 'Centro Habana',
      parentId: 'cu-la-habana',
      administrativeCode: '2303',
      description:
        'Unidad territorial administrativa de referencia: Centro Habana. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-la-habana-vieja',
      type: 'municipality',
      name: 'La Habana Vieja',
      parentId: 'cu-la-habana',
      administrativeCode: '2304',
      description:
        'Unidad territorial administrativa de referencia: La Habana Vieja. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-regla',
      type: 'municipality',
      name: 'Regla',
      parentId: 'cu-la-habana',
      administrativeCode: '2305',
      description:
        'Unidad territorial administrativa de referencia: Regla. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-la-habana-del-este',
      type: 'municipality',
      name: 'La Habana del Este',
      parentId: 'cu-la-habana',
      administrativeCode: '2306',
      description:
        'Unidad territorial administrativa de referencia: La Habana del Este. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-guanabacoa',
      type: 'municipality',
      name: 'Guanabacoa',
      parentId: 'cu-la-habana',
      administrativeCode: '2307',
      description:
        'Unidad territorial administrativa de referencia: Guanabacoa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-san-miguel-del-padron',
      type: 'municipality',
      name: 'San Miguel del Padrón',
      parentId: 'cu-la-habana',
      administrativeCode: '2308',
      description:
        'Unidad territorial administrativa de referencia: San Miguel del Padrón. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-diez-de-octubre',
      type: 'municipality',
      name: 'Diez de Octubre',
      parentId: 'cu-la-habana',
      administrativeCode: '2309',
      description:
        'Unidad territorial administrativa de referencia: Diez de Octubre. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-cerro',
      type: 'municipality',
      name: 'Cerro',
      parentId: 'cu-la-habana',
      administrativeCode: '2310',
      description:
        'Unidad territorial administrativa de referencia: Cerro. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-marianao',
      type: 'municipality',
      name: 'Marianao',
      parentId: 'cu-la-habana',
      administrativeCode: '2311',
      description:
        'Unidad territorial administrativa de referencia: Marianao. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-la-lisa',
      type: 'municipality',
      name: 'La Lisa',
      parentId: 'cu-la-habana',
      administrativeCode: '2312',
      description:
        'Unidad territorial administrativa de referencia: La Lisa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-boyeros',
      type: 'municipality',
      name: 'Boyeros',
      parentId: 'cu-la-habana',
      administrativeCode: '2313',
      description:
        'Unidad territorial administrativa de referencia: Boyeros. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-arroyo-naranjo',
      type: 'municipality',
      name: 'Arroyo Naranjo',
      parentId: 'cu-la-habana',
      administrativeCode: '2314',
      description:
        'Unidad territorial administrativa de referencia: Arroyo Naranjo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-la-habana-cotorro',
      type: 'municipality',
      name: 'Cotorro',
      parentId: 'cu-la-habana',
      administrativeCode: '2315',
      description:
        'Unidad territorial administrativa de referencia: Cotorro. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-bejucal',
      type: 'municipality',
      name: 'Bejucal',
      parentId: 'cu-mayabeque',
      administrativeCode: '2401',
      description:
        'Unidad territorial administrativa de referencia: Bejucal. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-san-jose-de-las-lajas',
      type: 'municipality',
      name: 'San José de las Lajas',
      parentId: 'cu-mayabeque',
      administrativeCode: '2402',
      description:
        'Unidad territorial administrativa de referencia: San José de las Lajas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-jaruco',
      type: 'municipality',
      name: 'Jaruco',
      parentId: 'cu-mayabeque',
      administrativeCode: '2403',
      description:
        'Unidad territorial administrativa de referencia: Jaruco. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-santa-cruz-del-norte',
      type: 'municipality',
      name: 'Santa Cruz del Norte',
      parentId: 'cu-mayabeque',
      administrativeCode: '2404',
      description:
        'Unidad territorial administrativa de referencia: Santa Cruz del Norte. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-madruga',
      type: 'municipality',
      name: 'Madruga',
      parentId: 'cu-mayabeque',
      administrativeCode: '2405',
      description:
        'Unidad territorial administrativa de referencia: Madruga. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-nueva-paz',
      type: 'municipality',
      name: 'Nueva Paz',
      parentId: 'cu-mayabeque',
      administrativeCode: '2406',
      description:
        'Unidad territorial administrativa de referencia: Nueva Paz. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-san-nicolas',
      type: 'municipality',
      name: 'San Nicolás',
      parentId: 'cu-mayabeque',
      administrativeCode: '2407',
      description:
        'Unidad territorial administrativa de referencia: San Nicolás. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-guines',
      type: 'municipality',
      name: 'Güines',
      parentId: 'cu-mayabeque',
      administrativeCode: '2408',
      description:
        'Unidad territorial administrativa de referencia: Güines. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-melena-del-sur',
      type: 'municipality',
      name: 'Melena del Sur',
      parentId: 'cu-mayabeque',
      administrativeCode: '2409',
      description:
        'Unidad territorial administrativa de referencia: Melena del Sur. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-batabano',
      type: 'municipality',
      name: 'Batabanó',
      parentId: 'cu-mayabeque',
      administrativeCode: '2410',
      description:
        'Unidad territorial administrativa de referencia: Batabanó. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-mayabeque-quivican',
      type: 'municipality',
      name: 'Quivicán',
      parentId: 'cu-mayabeque',
      administrativeCode: '2411',
      description:
        'Unidad territorial administrativa de referencia: Quivicán. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-matanzas',
      type: 'municipality',
      name: 'Matanzas',
      parentId: 'cu-matanzas',
      administrativeCode: '2501',
      description:
        'Unidad territorial administrativa de referencia: Matanzas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-cardenas',
      type: 'municipality',
      name: 'Cárdenas',
      parentId: 'cu-matanzas',
      administrativeCode: '2502',
      description:
        'Unidad territorial administrativa de referencia: Cárdenas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-marti',
      type: 'municipality',
      name: 'Martí',
      parentId: 'cu-matanzas',
      administrativeCode: '2503',
      description:
        'Unidad territorial administrativa de referencia: Martí. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-colon',
      type: 'municipality',
      name: 'Colón',
      parentId: 'cu-matanzas',
      administrativeCode: '2504',
      description:
        'Unidad territorial administrativa de referencia: Colón. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-perico',
      type: 'municipality',
      name: 'Perico',
      parentId: 'cu-matanzas',
      administrativeCode: '2505',
      description:
        'Unidad territorial administrativa de referencia: Perico. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-jovellanos',
      type: 'municipality',
      name: 'Jovellanos',
      parentId: 'cu-matanzas',
      administrativeCode: '2506',
      description:
        'Unidad territorial administrativa de referencia: Jovellanos. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-pedro-betancourt',
      type: 'municipality',
      name: 'Pedro Betancourt',
      parentId: 'cu-matanzas',
      administrativeCode: '2507',
      description:
        'Unidad territorial administrativa de referencia: Pedro Betancourt. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-limonar',
      type: 'municipality',
      name: 'Limonar',
      parentId: 'cu-matanzas',
      administrativeCode: '2508',
      description:
        'Unidad territorial administrativa de referencia: Limonar. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-union-de-reyes',
      type: 'municipality',
      name: 'Unión de Reyes',
      parentId: 'cu-matanzas',
      administrativeCode: '2509',
      description:
        'Unidad territorial administrativa de referencia: Unión de Reyes. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-cienaga-de-zapata',
      type: 'municipality',
      name: 'Ciénaga de Zapata',
      parentId: 'cu-matanzas',
      administrativeCode: '2510',
      description:
        'Unidad territorial administrativa de referencia: Ciénaga de Zapata. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-jaguey-grande',
      type: 'municipality',
      name: 'Jagüey Grande',
      parentId: 'cu-matanzas',
      administrativeCode: '2511',
      description:
        'Unidad territorial administrativa de referencia: Jagüey Grande. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-calimete',
      type: 'municipality',
      name: 'Calimete',
      parentId: 'cu-matanzas',
      administrativeCode: '2512',
      description:
        'Unidad territorial administrativa de referencia: Calimete. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-matanzas-los-arabos',
      type: 'municipality',
      name: 'Los Arabos',
      parentId: 'cu-matanzas',
      administrativeCode: '2513',
      description:
        'Unidad territorial administrativa de referencia: Los Arabos. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-corralillo',
      type: 'municipality',
      name: 'Corralillo',
      parentId: 'cu-villa-clara',
      administrativeCode: '2601',
      description:
        'Unidad territorial administrativa de referencia: Corralillo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-quemado-de-guines',
      type: 'municipality',
      name: 'Quemado de Güines',
      parentId: 'cu-villa-clara',
      administrativeCode: '2602',
      description:
        'Unidad territorial administrativa de referencia: Quemado de Güines. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-sagua-la-grande',
      type: 'municipality',
      name: 'Sagua la Grande',
      parentId: 'cu-villa-clara',
      administrativeCode: '2603',
      description:
        'Unidad territorial administrativa de referencia: Sagua la Grande. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-encrucijada',
      type: 'municipality',
      name: 'Encrucijada',
      parentId: 'cu-villa-clara',
      administrativeCode: '2604',
      description:
        'Unidad territorial administrativa de referencia: Encrucijada. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-camajuani',
      type: 'municipality',
      name: 'Camajuaní',
      parentId: 'cu-villa-clara',
      administrativeCode: '2605',
      description:
        'Unidad territorial administrativa de referencia: Camajuaní. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-caibarien',
      type: 'municipality',
      name: 'Caibarién',
      parentId: 'cu-villa-clara',
      administrativeCode: '2606',
      description:
        'Unidad territorial administrativa de referencia: Caibarién. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-remedios',
      type: 'municipality',
      name: 'Remedios',
      parentId: 'cu-villa-clara',
      administrativeCode: '2607',
      description:
        'Unidad territorial administrativa de referencia: Remedios. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-placetas',
      type: 'municipality',
      name: 'Placetas',
      parentId: 'cu-villa-clara',
      administrativeCode: '2608',
      description:
        'Unidad territorial administrativa de referencia: Placetas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-santa-clara',
      type: 'municipality',
      name: 'Santa Clara',
      parentId: 'cu-villa-clara',
      administrativeCode: '2609',
      description:
        'Unidad territorial administrativa de referencia: Santa Clara. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-cifuentes',
      type: 'municipality',
      name: 'Cifuentes',
      parentId: 'cu-villa-clara',
      administrativeCode: '2610',
      description:
        'Unidad territorial administrativa de referencia: Cifuentes. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-santo-domingo',
      type: 'municipality',
      name: 'Santo Domingo',
      parentId: 'cu-villa-clara',
      administrativeCode: '2611',
      description:
        'Unidad territorial administrativa de referencia: Santo Domingo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-ranchuelo',
      type: 'municipality',
      name: 'Ranchuelo',
      parentId: 'cu-villa-clara',
      administrativeCode: '2612',
      description:
        'Unidad territorial administrativa de referencia: Ranchuelo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-villa-clara-manicaragua',
      type: 'municipality',
      name: 'Manicaragua',
      parentId: 'cu-villa-clara',
      administrativeCode: '2613',
      description:
        'Unidad territorial administrativa de referencia: Manicaragua. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos-aguada-de-pasajeros',
      type: 'municipality',
      name: 'Aguada de Pasajeros',
      parentId: 'cu-cienfuegos',
      administrativeCode: '2701',
      description:
        'Unidad territorial administrativa de referencia: Aguada de Pasajeros. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos-rodas',
      type: 'municipality',
      name: 'Rodas',
      parentId: 'cu-cienfuegos',
      administrativeCode: '2702',
      description:
        'Unidad territorial administrativa de referencia: Rodas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos-palmira',
      type: 'municipality',
      name: 'Palmira',
      parentId: 'cu-cienfuegos',
      administrativeCode: '2703',
      description:
        'Unidad territorial administrativa de referencia: Palmira. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos-lajas',
      type: 'municipality',
      name: 'Lajas',
      parentId: 'cu-cienfuegos',
      administrativeCode: '2704',
      description:
        'Unidad territorial administrativa de referencia: Lajas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos-cruces',
      type: 'municipality',
      name: 'Cruces',
      parentId: 'cu-cienfuegos',
      administrativeCode: '2705',
      description:
        'Unidad territorial administrativa de referencia: Cruces. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos-cumanayagua',
      type: 'municipality',
      name: 'Cumanayagua',
      parentId: 'cu-cienfuegos',
      administrativeCode: '2706',
      description:
        'Unidad territorial administrativa de referencia: Cumanayagua. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos-cienfuegos',
      type: 'municipality',
      name: 'Cienfuegos',
      parentId: 'cu-cienfuegos',
      administrativeCode: '2707',
      description:
        'Unidad territorial administrativa de referencia: Cienfuegos. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-cienfuegos-abreus',
      type: 'municipality',
      name: 'Abreus',
      parentId: 'cu-cienfuegos',
      administrativeCode: '2708',
      description:
        'Unidad territorial administrativa de referencia: Abreus. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus-yaguajay',
      type: 'municipality',
      name: 'Yaguajay',
      parentId: 'cu-sancti-spiritus',
      administrativeCode: '2801',
      description:
        'Unidad territorial administrativa de referencia: Yaguajay. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus-jatibonico',
      type: 'municipality',
      name: 'Jatibonico',
      parentId: 'cu-sancti-spiritus',
      administrativeCode: '2802',
      description:
        'Unidad territorial administrativa de referencia: Jatibonico. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus-taguasco',
      type: 'municipality',
      name: 'Taguasco',
      parentId: 'cu-sancti-spiritus',
      administrativeCode: '2803',
      description:
        'Unidad territorial administrativa de referencia: Taguasco. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus-cabaiguan',
      type: 'municipality',
      name: 'Cabaiguán',
      parentId: 'cu-sancti-spiritus',
      administrativeCode: '2804',
      description:
        'Unidad territorial administrativa de referencia: Cabaiguán. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus-fomento',
      type: 'municipality',
      name: 'Fomento',
      parentId: 'cu-sancti-spiritus',
      administrativeCode: '2805',
      description:
        'Unidad territorial administrativa de referencia: Fomento. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus-trinidad',
      type: 'municipality',
      name: 'Trinidad',
      parentId: 'cu-sancti-spiritus',
      administrativeCode: '2806',
      description:
        'Unidad territorial administrativa de referencia: Trinidad. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus-sancti-spiritus',
      type: 'municipality',
      name: 'Sancti Spíritus',
      parentId: 'cu-sancti-spiritus',
      administrativeCode: '2807',
      description:
        'Unidad territorial administrativa de referencia: Sancti Spíritus. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-sancti-spiritus-la-sierpe',
      type: 'municipality',
      name: 'La Sierpe',
      parentId: 'cu-sancti-spiritus',
      administrativeCode: '2808',
      description:
        'Unidad territorial administrativa de referencia: La Sierpe. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-chambas',
      type: 'municipality',
      name: 'Chambas',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2901',
      description:
        'Unidad territorial administrativa de referencia: Chambas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-moron',
      type: 'municipality',
      name: 'Morón',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2902',
      description:
        'Unidad territorial administrativa de referencia: Morón. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-bolivia',
      type: 'municipality',
      name: 'Bolivia',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2903',
      description:
        'Unidad territorial administrativa de referencia: Bolivia. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-primero-de-enero',
      type: 'municipality',
      name: 'Primero de Enero',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2904',
      description:
        'Unidad territorial administrativa de referencia: Primero de Enero. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-ciro-redondo',
      type: 'municipality',
      name: 'Ciro Redondo',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2905',
      description:
        'Unidad territorial administrativa de referencia: Ciro Redondo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-florencia',
      type: 'municipality',
      name: 'Florencia',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2906',
      description:
        'Unidad territorial administrativa de referencia: Florencia. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-majagua',
      type: 'municipality',
      name: 'Majagua',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2907',
      description:
        'Unidad territorial administrativa de referencia: Majagua. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-ciego-de-avila',
      type: 'municipality',
      name: 'Ciego de Ávila',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2908',
      description:
        'Unidad territorial administrativa de referencia: Ciego de Ávila. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-venezuela',
      type: 'municipality',
      name: 'Venezuela',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2909',
      description:
        'Unidad territorial administrativa de referencia: Venezuela. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-ciego-de-avila-baragua',
      type: 'municipality',
      name: 'Baraguá',
      parentId: 'cu-ciego-de-avila',
      administrativeCode: '2910',
      description:
        'Unidad territorial administrativa de referencia: Baraguá. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-carlos-m-de-cespedes',
      type: 'municipality',
      name: 'Carlos M. de Céspedes',
      parentId: 'cu-camaguey',
      administrativeCode: '3001',
      description:
        'Unidad territorial administrativa de referencia: Carlos M. de Céspedes. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-esmeralda',
      type: 'municipality',
      name: 'Esmeralda',
      parentId: 'cu-camaguey',
      administrativeCode: '3002',
      description:
        'Unidad territorial administrativa de referencia: Esmeralda. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-sierra-de-cubitas',
      type: 'municipality',
      name: 'Sierra de Cubitas',
      parentId: 'cu-camaguey',
      administrativeCode: '3003',
      description:
        'Unidad territorial administrativa de referencia: Sierra de Cubitas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-minas',
      type: 'municipality',
      name: 'Minas',
      parentId: 'cu-camaguey',
      administrativeCode: '3004',
      description:
        'Unidad territorial administrativa de referencia: Minas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-nuevitas',
      type: 'municipality',
      name: 'Nuevitas',
      parentId: 'cu-camaguey',
      administrativeCode: '3005',
      description:
        'Unidad territorial administrativa de referencia: Nuevitas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-guaimaro',
      type: 'municipality',
      name: 'Guáimaro',
      parentId: 'cu-camaguey',
      administrativeCode: '3006',
      description:
        'Unidad territorial administrativa de referencia: Guáimaro. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-sibanicu',
      type: 'municipality',
      name: 'Sibanicú',
      parentId: 'cu-camaguey',
      administrativeCode: '3007',
      description:
        'Unidad territorial administrativa de referencia: Sibanicú. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-camaguey',
      type: 'municipality',
      name: 'Camagüey',
      parentId: 'cu-camaguey',
      administrativeCode: '3008',
      description:
        'Unidad territorial administrativa de referencia: Camagüey. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-florida',
      type: 'municipality',
      name: 'Florida',
      parentId: 'cu-camaguey',
      administrativeCode: '3009',
      description:
        'Unidad territorial administrativa de referencia: Florida. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-vertientes',
      type: 'municipality',
      name: 'Vertientes',
      parentId: 'cu-camaguey',
      administrativeCode: '3010',
      description:
        'Unidad territorial administrativa de referencia: Vertientes. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-jimaguayu',
      type: 'municipality',
      name: 'Jimaguayú',
      parentId: 'cu-camaguey',
      administrativeCode: '3011',
      description:
        'Unidad territorial administrativa de referencia: Jimaguayú. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-najasa',
      type: 'municipality',
      name: 'Najasa',
      parentId: 'cu-camaguey',
      administrativeCode: '3012',
      description:
        'Unidad territorial administrativa de referencia: Najasa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-camaguey-santa-cruz-del-sur',
      type: 'municipality',
      name: 'Santa Cruz del Sur',
      parentId: 'cu-camaguey',
      administrativeCode: '3013',
      description:
        'Unidad territorial administrativa de referencia: Santa Cruz del Sur. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas-manati',
      type: 'municipality',
      name: 'Manatí',
      parentId: 'cu-las-tunas',
      administrativeCode: '3101',
      description:
        'Unidad territorial administrativa de referencia: Manatí. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas-puerto-padre',
      type: 'municipality',
      name: 'Puerto Padre',
      parentId: 'cu-las-tunas',
      administrativeCode: '3102',
      description:
        'Unidad territorial administrativa de referencia: Puerto Padre. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas-jesus-menendez',
      type: 'municipality',
      name: 'Jesús Menéndez',
      parentId: 'cu-las-tunas',
      administrativeCode: '3103',
      description:
        'Unidad territorial administrativa de referencia: Jesús Menéndez. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas-majibacoa',
      type: 'municipality',
      name: 'Majibacoa',
      parentId: 'cu-las-tunas',
      administrativeCode: '3104',
      description:
        'Unidad territorial administrativa de referencia: Majibacoa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas-las-tunas',
      type: 'municipality',
      name: 'Las Tunas',
      parentId: 'cu-las-tunas',
      administrativeCode: '3105',
      description:
        'Unidad territorial administrativa de referencia: Las Tunas. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas-jobabo',
      type: 'municipality',
      name: 'Jobabo',
      parentId: 'cu-las-tunas',
      administrativeCode: '3106',
      description:
        'Unidad territorial administrativa de referencia: Jobabo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas-colombia',
      type: 'municipality',
      name: 'Colombia',
      parentId: 'cu-las-tunas',
      administrativeCode: '3107',
      description:
        'Unidad territorial administrativa de referencia: Colombia. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-las-tunas-amancio',
      type: 'municipality',
      name: 'Amancio',
      parentId: 'cu-las-tunas',
      administrativeCode: '3108',
      description:
        'Unidad territorial administrativa de referencia: Amancio. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-gibara',
      type: 'municipality',
      name: 'Gibara',
      parentId: 'cu-holguin',
      administrativeCode: '3201',
      description:
        'Unidad territorial administrativa de referencia: Gibara. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-rafael-freyre',
      type: 'municipality',
      name: 'Rafael Freyre',
      parentId: 'cu-holguin',
      administrativeCode: '3202',
      description:
        'Unidad territorial administrativa de referencia: Rafael Freyre. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-banes',
      type: 'municipality',
      name: 'Banes',
      parentId: 'cu-holguin',
      administrativeCode: '3203',
      description:
        'Unidad territorial administrativa de referencia: Banes. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-antilla',
      type: 'municipality',
      name: 'Antilla',
      parentId: 'cu-holguin',
      administrativeCode: '3204',
      description:
        'Unidad territorial administrativa de referencia: Antilla. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
      nameNote:
        'La extracción de texto del PDF de la ONEI muestra «Antillas»; la grafía oficial del municipio es «Antilla».',
    },
    {
      id: 'cu-holguin-baguanos',
      type: 'municipality',
      name: 'Báguanos',
      parentId: 'cu-holguin',
      administrativeCode: '3205',
      description:
        'Unidad territorial administrativa de referencia: Báguanos. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-holguin',
      type: 'municipality',
      name: 'Holguín',
      parentId: 'cu-holguin',
      administrativeCode: '3206',
      description:
        'Unidad territorial administrativa de referencia: Holguín. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-calixto-garcia',
      type: 'municipality',
      name: 'Calixto García',
      parentId: 'cu-holguin',
      administrativeCode: '3207',
      description:
        'Unidad territorial administrativa de referencia: Calixto García. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-cacocum',
      type: 'municipality',
      name: 'Cacocum',
      parentId: 'cu-holguin',
      administrativeCode: '3208',
      description:
        'Unidad territorial administrativa de referencia: Cacocum. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-urbano-noris',
      type: 'municipality',
      name: 'Urbano Noris',
      parentId: 'cu-holguin',
      administrativeCode: '3209',
      description:
        'Unidad territorial administrativa de referencia: Urbano Noris. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-cueto',
      type: 'municipality',
      name: 'Cueto',
      parentId: 'cu-holguin',
      administrativeCode: '3210',
      description:
        'Unidad territorial administrativa de referencia: Cueto. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-mayari',
      type: 'municipality',
      name: 'Mayarí',
      parentId: 'cu-holguin',
      administrativeCode: '3211',
      description:
        'Unidad territorial administrativa de referencia: Mayarí. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-frank-pais',
      type: 'municipality',
      name: 'Frank País',
      parentId: 'cu-holguin',
      administrativeCode: '3212',
      description:
        'Unidad territorial administrativa de referencia: Frank País. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-sagua-de-tanamo',
      type: 'municipality',
      name: 'Sagua de Tánamo',
      parentId: 'cu-holguin',
      administrativeCode: '3213',
      description:
        'Unidad territorial administrativa de referencia: Sagua de Tánamo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-holguin-moa',
      type: 'municipality',
      name: 'Moa',
      parentId: 'cu-holguin',
      administrativeCode: '3214',
      description:
        'Unidad territorial administrativa de referencia: Moa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-rio-cauto',
      type: 'municipality',
      name: 'Río Cauto',
      parentId: 'cu-granma',
      administrativeCode: '3301',
      description:
        'Unidad territorial administrativa de referencia: Río Cauto. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-cauto-cristo',
      type: 'municipality',
      name: 'Cauto Cristo',
      parentId: 'cu-granma',
      administrativeCode: '3302',
      description:
        'Unidad territorial administrativa de referencia: Cauto Cristo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-jiguani',
      type: 'municipality',
      name: 'Jiguaní',
      parentId: 'cu-granma',
      administrativeCode: '3303',
      description:
        'Unidad territorial administrativa de referencia: Jiguaní. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-bayamo',
      type: 'municipality',
      name: 'Bayamo',
      parentId: 'cu-granma',
      administrativeCode: '3304',
      description:
        'Unidad territorial administrativa de referencia: Bayamo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-yara',
      type: 'municipality',
      name: 'Yara',
      parentId: 'cu-granma',
      administrativeCode: '3305',
      description:
        'Unidad territorial administrativa de referencia: Yara. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-manzanillo',
      type: 'municipality',
      name: 'Manzanillo',
      parentId: 'cu-granma',
      administrativeCode: '3306',
      description:
        'Unidad territorial administrativa de referencia: Manzanillo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-campechuela',
      type: 'municipality',
      name: 'Campechuela',
      parentId: 'cu-granma',
      administrativeCode: '3307',
      description:
        'Unidad territorial administrativa de referencia: Campechuela. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-media-luna',
      type: 'municipality',
      name: 'Media Luna',
      parentId: 'cu-granma',
      administrativeCode: '3308',
      description:
        'Unidad territorial administrativa de referencia: Media Luna. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-niquero',
      type: 'municipality',
      name: 'Niquero',
      parentId: 'cu-granma',
      administrativeCode: '3309',
      description:
        'Unidad territorial administrativa de referencia: Niquero. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-pilon',
      type: 'municipality',
      name: 'Pilón',
      parentId: 'cu-granma',
      administrativeCode: '3310',
      description:
        'Unidad territorial administrativa de referencia: Pilón. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-bartolome-maso',
      type: 'municipality',
      name: 'Bartolomé Masó',
      parentId: 'cu-granma',
      administrativeCode: '3311',
      description:
        'Unidad territorial administrativa de referencia: Bartolomé Masó. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
      nameNote:
        'El PDF de la ONEI extrae «Bartolome Masó» sin tilde; la grafía oficial es «Bartolomé Masó».',
    },
    {
      id: 'cu-granma-buey-arriba',
      type: 'municipality',
      name: 'Buey Arriba',
      parentId: 'cu-granma',
      administrativeCode: '3312',
      description:
        'Unidad territorial administrativa de referencia: Buey Arriba. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-granma-guisa',
      type: 'municipality',
      name: 'Guisa',
      parentId: 'cu-granma',
      administrativeCode: '3313',
      description:
        'Unidad territorial administrativa de referencia: Guisa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba-contramaestre',
      type: 'municipality',
      name: 'Contramaestre',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3401',
      description:
        'Unidad territorial administrativa de referencia: Contramaestre. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba-mella',
      type: 'municipality',
      name: 'Mella',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3402',
      description:
        'Unidad territorial administrativa de referencia: Mella. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba-san-luis',
      type: 'municipality',
      name: 'San Luis',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3403',
      description:
        'Unidad territorial administrativa de referencia: San Luis. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba-segundo-frente',
      type: 'municipality',
      name: 'Segundo Frente',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3404',
      description:
        'Unidad territorial administrativa de referencia: Segundo Frente. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba-songo-la-maya',
      type: 'municipality',
      name: 'Songo–La Maya',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3405',
      description:
        'Unidad territorial administrativa de referencia: Songo–La Maya. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
      nameNote:
        'El PDF de la ONEI extrae «Songo - La Maya»; la grafía oficial usa raya: «Songo–La Maya».',
    },
    {
      id: 'cu-santiago-de-cuba-santiago-de-cuba',
      type: 'municipality',
      name: 'Santiago de Cuba',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3406',
      description:
        'Unidad territorial administrativa de referencia: Santiago de Cuba. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba-palma-soriano',
      type: 'municipality',
      name: 'Palma Soriano',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3407',
      description:
        'Unidad territorial administrativa de referencia: Palma Soriano. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba-tercer-frente',
      type: 'municipality',
      name: 'Tercer Frente',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3408',
      description:
        'Unidad territorial administrativa de referencia: Tercer Frente. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-santiago-de-cuba-guama',
      type: 'municipality',
      name: 'Guamá',
      parentId: 'cu-santiago-de-cuba',
      administrativeCode: '3409',
      description:
        'Unidad territorial administrativa de referencia: Guamá. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-el-salvador',
      type: 'municipality',
      name: 'El Salvador',
      parentId: 'cu-guantanamo',
      administrativeCode: '3501',
      description:
        'Unidad territorial administrativa de referencia: El Salvador. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-manuel-tames',
      type: 'municipality',
      name: 'Manuel Tames',
      parentId: 'cu-guantanamo',
      administrativeCode: '3502',
      description:
        'Unidad territorial administrativa de referencia: Manuel Tames. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-yateras',
      type: 'municipality',
      name: 'Yateras',
      parentId: 'cu-guantanamo',
      administrativeCode: '3503',
      description:
        'Unidad territorial administrativa de referencia: Yateras. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-baracoa',
      type: 'municipality',
      name: 'Baracoa',
      parentId: 'cu-guantanamo',
      administrativeCode: '3504',
      description:
        'Unidad territorial administrativa de referencia: Baracoa. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-maisi',
      type: 'municipality',
      name: 'Maisí',
      parentId: 'cu-guantanamo',
      administrativeCode: '3505',
      description:
        'Unidad territorial administrativa de referencia: Maisí. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-imias',
      type: 'municipality',
      name: 'Imias',
      parentId: 'cu-guantanamo',
      administrativeCode: '3506',
      description:
        'Unidad territorial administrativa de referencia: Imias. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-san-antonio-del-sur',
      type: 'municipality',
      name: 'San Antonio del Sur',
      parentId: 'cu-guantanamo',
      administrativeCode: '3507',
      description:
        'Unidad territorial administrativa de referencia: San Antonio del Sur. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-caimanera',
      type: 'municipality',
      name: 'Caimanera',
      parentId: 'cu-guantanamo',
      administrativeCode: '3508',
      description:
        'Unidad territorial administrativa de referencia: Caimanera. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-guantanamo',
      type: 'municipality',
      name: 'Guantánamo',
      parentId: 'cu-guantanamo',
      administrativeCode: '3509',
      description:
        'Unidad territorial administrativa de referencia: Guantánamo. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
    {
      id: 'cu-guantanamo-niceto-perez',
      type: 'municipality',
      name: 'Niceto Pérez',
      parentId: 'cu-guantanamo',
      administrativeCode: '3510',
      description:
        'Unidad territorial administrativa de referencia: Niceto Pérez. Sin geometría, sin límites y sin contenido jugable.',
      status: 'draft',
    },
  ],
};
