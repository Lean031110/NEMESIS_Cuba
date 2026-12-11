// Official political-administrative division of Cuba, as published by the ONEI.
//
// Source of record: "Cuba. División Político-Administrativa (DPA)", ONEI,
// https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF (consulted 2026-12-08).
// That document lists 15 territories (21..35) plus the special municipality (40)
// with their municipalities numbered from 01.
//
// Rules applied here:
//   - codes are copied exactly as the ONEI table numbers them (province 21..35,
//     special municipality 40, municipality = province code + 2 digits);
//   - names keep the official Spanish spelling, including accents;
//   - nothing is added: no geometry, no coordinates, no neighbourhoods, no
//     population, no capitals;
//   - where the PDF text extraction lost an accent or merged a hyphen, the
//     official spelling is used and the difference is recorded in `nameNote`.
//
// This is a territorial reference, not a playable map.

export const SOURCE_DPA = {
  id: 'src-onei-dpa',
  title: 'Cuba. División Político-Administrativa (DPA)',
  publisher: 'Oficina Nacional de Estadística e Información (ONEI), República de Cuba',
  url: 'https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF',
  accessDate: '2026-12-08',
  claim:
    'Tabla oficial de la división político-administrativa: territorios 21 a 35 y 40 (Isla de la Juventud), con los municipios de cada territorio numerados desde 01. Es la fuente de los códigos y de los nombres de este paquete.',
};

export const SOURCE_LEY_110 = {
  id: 'src-ley-110',
  title:
    'Ley No. 110 «Modificativa de la Ley No. 1304 de 3 de julio de 1976 de la División Político-Administrativa» (Gaceta Oficial No. 023/2010)',
  publisher: 'Asamblea Nacional del Poder Popular de la República de Cuba',
  url: 'http://juriscuba.com/wp-content/uploads/2015/10/Ley-No.-110-De-la-Division-Politica-Administrativa.pdf',
  accessDate: '2026-12-08',
  claim:
    'Establece la división vigente en quince provincias y ciento sesenta y ocho municipios, incluido el municipio especial Isla de la Juventud, con efecto desde el 1 de enero de 2011.',
};

export const SOURCE_ANUARIO_2024 = {
  id: 'src-onei-anuario-demografico-2024',
  title: 'Anuario Demográfico de Cuba 2024',
  publisher: 'Oficina Nacional de Estadística e Información (ONEI)',
  url: 'http://www.onei.gob.cu/sites/default/files/publicaciones/2025-07/00-anuario-demografico-2024.pdf',
  accessDate: '2026-12-08',
  claim:
    'Confirma que la División Político-Administrativa regulada por el Decreto-Ley 269 de 2010 y la Ley 110 de 2010 comprende 15 provincias y 168 municipios, y que la ONEI opera con 15 oficinas provinciales y 168 municipales.',
};

/**
 * 15 provinces + the special municipality, each with its municipalities.
 * `code` is the ONEI territory code; municipality codes are `<territory><nn>`.
 */
export const TERRITORIES = [
  {
    code: '21',
    name: 'Pinar del Río',
    municipalities: [
      ['01', 'Sandino'],
      ['02', 'Mantua'],
      ['03', 'Minas de Matahambre'],
      ['04', 'Viñales'],
      ['05', 'La Palma'],
      ['06', 'Los Palacios'],
      ['07', 'Consolación del Sur'],
      ['08', 'Pinar del Río'],
      ['09', 'San Luis'],
      ['10', 'San Juan y Martínez'],
      ['11', 'Guane'],
    ],
  },
  {
    code: '22',
    name: 'Artemisa',
    municipalities: [
      ['01', 'Bahía Honda'],
      ['02', 'Mariel'],
      ['03', 'Guanajay'],
      ['04', 'Caimito'],
      ['05', 'Bauta'],
      ['06', 'San Antonio de los Baños'],
      ['07', 'Güira de Melena'],
      ['08', 'Alquízar'],
      ['09', 'Artemisa'],
      ['10', 'Candelaria'],
      ['11', 'San Cristóbal'],
    ],
  },
  {
    code: '23',
    name: 'La Habana',
    municipalities: [
      ['01', 'Playa'],
      ['02', 'Plaza de la Revolución'],
      ['03', 'Centro Habana'],
      ['04', 'La Habana Vieja'],
      ['05', 'Regla'],
      ['06', 'La Habana del Este'],
      ['07', 'Guanabacoa'],
      ['08', 'San Miguel del Padrón'],
      ['09', 'Diez de Octubre'],
      ['10', 'Cerro'],
      ['11', 'Marianao'],
      ['12', 'La Lisa'],
      ['13', 'Boyeros'],
      ['14', 'Arroyo Naranjo'],
      ['15', 'Cotorro'],
    ],
  },
  {
    code: '24',
    name: 'Mayabeque',
    municipalities: [
      ['01', 'Bejucal'],
      ['02', 'San José de las Lajas'],
      ['03', 'Jaruco'],
      ['04', 'Santa Cruz del Norte'],
      ['05', 'Madruga'],
      ['06', 'Nueva Paz'],
      ['07', 'San Nicolás'],
      ['08', 'Güines'],
      ['09', 'Melena del Sur'],
      ['10', 'Batabanó'],
      ['11', 'Quivicán'],
    ],
  },
  {
    code: '25',
    name: 'Matanzas',
    municipalities: [
      ['01', 'Matanzas'],
      ['02', 'Cárdenas'],
      ['03', 'Martí'],
      ['04', 'Colón'],
      ['05', 'Perico'],
      ['06', 'Jovellanos'],
      ['07', 'Pedro Betancourt'],
      ['08', 'Limonar'],
      ['09', 'Unión de Reyes'],
      ['10', 'Ciénaga de Zapata'],
      ['11', 'Jagüey Grande'],
      ['12', 'Calimete'],
      ['13', 'Los Arabos'],
    ],
  },
  {
    code: '26',
    name: 'Villa Clara',
    municipalities: [
      ['01', 'Corralillo'],
      ['02', 'Quemado de Güines'],
      ['03', 'Sagua la Grande'],
      ['04', 'Encrucijada'],
      ['05', 'Camajuaní'],
      ['06', 'Caibarién'],
      ['07', 'Remedios'],
      ['08', 'Placetas'],
      ['09', 'Santa Clara'],
      ['10', 'Cifuentes'],
      ['11', 'Santo Domingo'],
      ['12', 'Ranchuelo'],
      ['13', 'Manicaragua'],
    ],
  },
  {
    code: '27',
    name: 'Cienfuegos',
    municipalities: [
      ['01', 'Aguada de Pasajeros'],
      ['02', 'Rodas'],
      ['03', 'Palmira'],
      ['04', 'Lajas'],
      ['05', 'Cruces'],
      ['06', 'Cumanayagua'],
      ['07', 'Cienfuegos'],
      ['08', 'Abreus'],
    ],
  },
  {
    code: '28',
    name: 'Sancti Spíritus',
    municipalities: [
      ['01', 'Yaguajay'],
      ['02', 'Jatibonico'],
      ['03', 'Taguasco'],
      ['04', 'Cabaiguán'],
      ['05', 'Fomento'],
      ['06', 'Trinidad'],
      ['07', 'Sancti Spíritus'],
      ['08', 'La Sierpe'],
    ],
  },
  {
    code: '29',
    name: 'Ciego de Ávila',
    municipalities: [
      ['01', 'Chambas'],
      ['02', 'Morón'],
      ['03', 'Bolivia'],
      ['04', 'Primero de Enero'],
      ['05', 'Ciro Redondo'],
      ['06', 'Florencia'],
      ['07', 'Majagua'],
      ['08', 'Ciego de Ávila'],
      ['09', 'Venezuela'],
      ['10', 'Baraguá'],
    ],
  },
  {
    code: '30',
    name: 'Camagüey',
    municipalities: [
      ['01', 'Carlos M. de Céspedes'],
      ['02', 'Esmeralda'],
      ['03', 'Sierra de Cubitas'],
      ['04', 'Minas'],
      ['05', 'Nuevitas'],
      ['06', 'Guáimaro'],
      ['07', 'Sibanicú'],
      ['08', 'Camagüey'],
      ['09', 'Florida'],
      ['10', 'Vertientes'],
      ['11', 'Jimaguayú'],
      ['12', 'Najasa'],
      ['13', 'Santa Cruz del Sur'],
    ],
  },
  {
    code: '31',
    name: 'Las Tunas',
    municipalities: [
      ['01', 'Manatí'],
      ['02', 'Puerto Padre'],
      ['03', 'Jesús Menéndez'],
      ['04', 'Majibacoa'],
      ['05', 'Las Tunas'],
      ['06', 'Jobabo'],
      ['07', 'Colombia'],
      ['08', 'Amancio'],
    ],
  },
  {
    code: '32',
    name: 'Holguín',
    municipalities: [
      ['01', 'Gibara'],
      ['02', 'Rafael Freyre'],
      ['03', 'Banes'],
      [
        '04',
        'Antilla',
        {
          nameNote:
            'La extracción de texto del PDF de la ONEI muestra «Antillas»; la grafía oficial del municipio es «Antilla».',
        },
      ],
      ['05', 'Báguanos'],
      ['06', 'Holguín'],
      ['07', 'Calixto García'],
      ['08', 'Cacocum'],
      ['09', 'Urbano Noris'],
      ['10', 'Cueto'],
      ['11', 'Mayarí'],
      ['12', 'Frank País'],
      ['13', 'Sagua de Tánamo'],
      ['14', 'Moa'],
    ],
  },
  {
    code: '33',
    name: 'Granma',
    municipalities: [
      ['01', 'Río Cauto'],
      ['02', 'Cauto Cristo'],
      ['03', 'Jiguaní'],
      ['04', 'Bayamo'],
      ['05', 'Yara'],
      ['06', 'Manzanillo'],
      ['07', 'Campechuela'],
      ['08', 'Media Luna'],
      ['09', 'Niquero'],
      ['10', 'Pilón'],
      [
        '11',
        'Bartolomé Masó',
        {
          nameNote:
            'El PDF de la ONEI extrae «Bartolome Masó» sin tilde; la grafía oficial es «Bartolomé Masó».',
        },
      ],
      ['12', 'Buey Arriba'],
      ['13', 'Guisa'],
    ],
  },
  {
    code: '34',
    name: 'Santiago de Cuba',
    municipalities: [
      ['01', 'Contramaestre'],
      ['02', 'Mella'],
      ['03', 'San Luis'],
      ['04', 'Segundo Frente'],
      [
        '05',
        'Songo–La Maya',
        {
          nameNote:
            'El PDF de la ONEI extrae «Songo - La Maya»; la grafía oficial usa raya: «Songo–La Maya».',
        },
      ],
      ['06', 'Santiago de Cuba'],
      ['07', 'Palma Soriano'],
      ['08', 'Tercer Frente'],
      ['09', 'Guamá'],
    ],
  },
  {
    code: '35',
    name: 'Guantánamo',
    municipalities: [
      ['01', 'El Salvador'],
      ['02', 'Manuel Tames'],
      ['03', 'Yateras'],
      ['04', 'Baracoa'],
      ['05', 'Maisí'],
      ['06', 'Imias'],
      ['07', 'San Antonio del Sur'],
      ['08', 'Caimanera'],
      ['09', 'Guantánamo'],
      ['10', 'Niceto Pérez'],
    ],
  },
];

/**
 * The special municipality is a first-level territory *and* one of the 168
 * municipalities. It is deliberately NOT modelled as a province containing a
 * municipality: that would double-count it and misrepresent docs/05.
 */
export const SPECIAL_MUNICIPALITY = {
  code: '40',
  municipalityCode: '01',
  name: 'Isla de la Juventud',
};

export const EXPECTED = Object.freeze({
  provinces: 15,
  specialMunicipalities: 1,
  municipalities: 168,
});
