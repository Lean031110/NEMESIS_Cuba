/**
 * Academia Némesis: ayuda, tutoriales, manuales, FAQ y reglas.
 *
 * El contenido se apoya en funciones reales del repositorio. Lo que no existe
 * se marca como pendiente en lugar de describirse como disponible.
 */

export interface FaqEntry {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly category: 'cuenta' | 'juego' | 'comunidad' | 'privacidad' | 'tecnico';
}

export const FAQ: readonly FaqEntry[] = [
  {
    id: 'que-es',
    question: '¿Qué es NÉMESIS CUBA?',
    answer:
      'Un simulador de vida persistente inspirado en la Cuba contemporánea. Creas un personaje, vives en un barrio, trabajas, administras recursos y convives con otras personas. Es ficción: no representa un lugar real ni sustituye a ningún servicio.',
    category: 'juego',
  },
  {
    id: 'es-gratis',
    question: '¿Es gratis? ¿Hay dinero real?',
    answer:
      'El prototipo es gratuito y no hay pagos. La economía del juego es ficticia: no existen premios canjeables, apuestas con valor monetario ni transferencias de dinero real.',
    category: 'juego',
  },
  {
    id: 'cuando-jugar',
    question: '¿Puedo jugar ya?',
    answer:
      'Puedes registrarte y entrar a la zona de prueba si el despliegue tiene correo configurado. El mundo jugable actual es un barrio ficticio, no el mapa nacional.',
    category: 'juego',
  },
  {
    id: 'personajes',
    question: '¿Puedo crear varios personajes?',
    answer:
      'No en esta fase. Cada cuenta tiene un personaje activo. La pantalla de creación configura ese personaje existente; no crea uno nuevo.',
    category: 'cuenta',
  },
  {
    id: 'datos',
    question: '¿Qué datos piden para registrarme?',
    answer:
      'Solo nombre de usuario, correo y contraseña. No pedimos nombre legal, teléfono, dirección ni datos bancarios. El correo no se publica en el perfil.',
    category: 'privacidad',
  },
  {
    id: 'contrasena',
    question: '¿Qué requisitos tiene la contraseña?',
    answer:
      'Entre 12 y 128 caracteres. El nombre de usuario tiene entre 3 y 32 caracteres y admite letras, números y guion bajo.',
    category: 'cuenta',
  },
  {
    id: 'verificacion',
    question: 'No me llega el correo de verificación',
    answer:
      'Si el despliegue no tiene un transporte SMTP configurado, la operación responde que el correo no está disponible. No es un fallo de tu cuenta: el envío no está operativo en ese entorno.',
    category: 'tecnico',
  },
  {
    id: 'sesion',
    question: '¿Dónde se guarda mi sesión?',
    answer:
      'En una cookie HttpOnly que JavaScript no puede leer. No usamos localStorage para el token. Al cerrar sesión, el servidor revoca la sesión.',
    category: 'privacidad',
  },
  {
    id: 'publicar',
    question: '¿Necesito cuenta para participar en la comunidad?',
    answer:
      'Puedes leer debates y sugerencias públicas sin cuenta. Para publicar, responder, reaccionar, votar o enviar un reporte necesitas una sesión.',
    category: 'comunidad',
  },
  {
    id: 'sugerencias-publicas',
    question: '¿Mi sugerencia será pública?',
    answer:
      'Solo si marcas el consentimiento explícito al enviarla. Puedes retirarlo después. Las sugerencias sin consentimiento permanecen privadas.',
    category: 'privacidad',
  },
];

export interface TutorialChapter {
  readonly id: string;
  readonly number: string;
  readonly title: string;
  readonly summary: string;
  readonly steps: readonly string[];
  readonly status: 'disponible' | 'planificado';
}

export const TUTORIALS: readonly TutorialChapter[] = [
  {
    id: 'cuenta',
    number: '01',
    title: 'Cómo crear una cuenta',
    summary: 'Registro con usuario, correo y contraseña, sin datos personales innecesarios.',
    steps: [
      'Abre «Crear cuenta» en la cabecera.',
      'Escribe un usuario de 3 a 32 caracteres: letras, números o guion bajo.',
      'Indica un correo válido y una contraseña de al menos 12 caracteres.',
      'Acepta los términos y la política de privacidad.',
      'Envía el formulario una sola vez y espera la respuesta del servidor.',
    ],
    status: 'disponible',
  },
  {
    id: 'verificar',
    number: '02',
    title: 'Cómo verificar el correo',
    summary: 'La cuenta no puede entrar hasta confirmar el correo.',
    steps: [
      'Abre el enlace del mensaje de verificación.',
      'El portal te llevará a la pantalla de verificación con el token en la URL.',
      'Pulsa «Verificar mi correo». El token se envía al servidor y no se guarda.',
      'Si el enlace caducó, pide uno nuevo desde la misma pantalla.',
    ],
    status: 'disponible',
  },
  {
    id: 'personaje',
    number: '03',
    title: 'Cómo configurar el personaje',
    summary: 'Nombre visible, apariencia y provincia de origen.',
    steps: [
      'Entra con una cuenta verificada.',
      'Abre «Crear personaje» desde la portada o el menú de tu cuenta.',
      'Revisa la presentación y continúa.',
      'Escribe el nombre visible y elige apariencia por categorías.',
      'Selecciona provincia y municipio; consulta la ficha del territorio.',
      'Revisa el resumen y confirma. Solo se muestra éxito cuando el servidor responde.',
    ],
    status: 'disponible',
  },
  {
    id: 'entrar-mundo',
    number: '04',
    title: 'Cómo entrar al mundo',
    summary: 'El motor se carga después de entrar, nunca en el portal.',
    steps: [
      'Inicia sesión desde «Entrar».',
      'Si es tu primera vez, completa la configuración del personaje.',
      'Pulsa «Jugar». La escena se carga en un fragmento separado.',
      'Tu posición se recupera del servidor.',
    ],
    status: 'disponible',
  },
  {
    id: 'moverse',
    number: '05',
    title: 'Cómo moverse',
    summary: 'Controles de teclado y táctiles con validación del servidor.',
    steps: [
      'Usa las flechas o WASD en escritorio.',
      'En móvil, usa los controles táctiles de la escena.',
      'Cada movimiento se envía como intención idempotente.',
      'El servidor valida distancia, energía, límites y colisiones.',
    ],
    status: 'disponible',
  },
  {
    id: 'estado',
    number: '06',
    title: 'Cómo interpretar las necesidades',
    summary: 'Energía, hambre, ánimo y hora de Cuba.',
    steps: [
      'El panel lateral muestra los medidores con su valor numérico.',
      'La hora y la siesta usan el reloj de Cuba, no el de tu dispositivo.',
      'Pulsa «Descansar» cuando el servidor lo permita.',
      'Si una lectura falla, el panel muestra un error con reintento.',
    ],
    status: 'disponible',
  },
  {
    id: 'inventario',
    number: '07',
    title: 'Cómo consultar el inventario',
    summary: 'Unidades reconocidas por el servidor, sin cálculos del cliente.',
    steps: [
      'Abre «Mi personaje» y selecciona la pestaña Inventario.',
      'Revisa nombre, categoría, unidad y cantidad.',
      'Las cantidades son las que devuelve el servidor.',
    ],
    status: 'disponible',
  },
  {
    id: 'perfil',
    number: '08',
    title: 'Cómo editar tu perfil público',
    summary: 'Biografía, ocupación y visibilidad por campo.',
    steps: [
      'Abre «Mi personaje» y la pestaña Perfil.',
      'Edita solo lo que quieras mostrar.',
      'Activa o desactiva la visibilidad de cada campo.',
      'Guarda. Si otra sesión cambió el perfil, verás un conflicto de versión.',
    ],
    status: 'disponible',
  },
  {
    id: 'comunidad',
    number: '09',
    title: 'Cómo participar en la comunidad',
    summary: 'Debates, respuestas, reacciones y sugerencias.',
    steps: [
      'Lee los debates sin cuenta.',
      'Para publicar, inicia sesión y elige una categoría.',
      'Escribe un título claro y un cuerpo con contexto.',
      'Respeta las reglas: nada de datos personales ni contenido abusivo.',
    ],
    status: 'disponible',
  },
  {
    id: 'sugerencias',
    number: '10',
    title: 'Cómo enviar una sugerencia',
    summary: 'Privada por defecto, pública solo con consentimiento.',
    steps: [
      'Entra y abre «Sugerencias».',
      'Elige categoría y describe la mejora.',
      'Decide si quieres que sea pública.',
      'Consulta su estado: en revisión, aceptada, rechazada o implementada.',
    ],
    status: 'disponible',
  },
  {
    id: 'reportar',
    number: '11',
    title: 'Cómo reportar un problema',
    summary: 'Reportes privados con código de seguimiento.',
    steps: [
      'Entra y abre «Reportar».',
      'Elige la categoría y describe el problema.',
      'Añade pasos, resultado esperado y resultado obtenido.',
      'Guarda el código de seguimiento que devuelve el servidor.',
    ],
    status: 'disponible',
  },
  {
    id: 'telefono',
    number: '12',
    title: 'Cómo utilizar el teléfono',
    summary: 'El teléfono y las notificaciones están especificados, aún no publicados.',
    steps: [
      'El catálogo de aplicaciones está documentado en el doc 18.',
      'La interfaz del teléfono no forma parte de esta entrega.',
      'No se muestra como disponible hasta que exista y esté probada.',
    ],
    status: 'planificado',
  },
];

export interface Manual {
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly requirements: readonly string[];
  readonly costs: string;
  readonly privacy: string;
  readonly commonErrors: readonly string[];
  readonly example: string;
  readonly version: string;
  readonly updatedAt: string;
}

export const MANUALS: readonly Manual[] = [
  {
    id: 'cuenta',
    title: 'Cuenta y sesión',
    purpose:
      'Crear una cuenta, verificar el correo, entrar, recuperar la contraseña y cerrar sesión.',
    requirements: [
      'Usuario de 3 a 32 caracteres ([A-Za-z0-9_]).',
      'Correo válido y contraseña de 12 a 128 caracteres.',
      'Transporte de correo configurado en el despliegue.',
    ],
    costs: 'Ninguno. El prototipo no cobra por crear una cuenta.',
    privacy:
      'El correo y el hash de contraseña viven en la cuenta. El correo no se publica. La sesión es una cookie HttpOnly.',
    commonErrors: [
      'email_unavailable: el servidor no puede enviar correo.',
      'email_not_verified: falta verificar el correo.',
      'invalid_credentials: usuario/correo o contraseña incorrectos.',
      'rate_limited: demasiados intentos en la ventana permitida.',
    ],
    example:
      'Registro: usuario «lean», correo personal, contraseña de 14 caracteres. Verificación desde el enlace y entrada con usuario o correo.',
    version: '1.0.0',
    updatedAt: '2026-12-10',
  },
  {
    id: 'personaje',
    title: 'Configuración inicial del personaje',
    purpose: 'Completar el personaje creado por el registro: nombre visible, apariencia y origen.',
    requirements: [
      'Sesión verificada.',
      'Provincia de primer nivel y municipio perteneciente a esa provincia.',
      'Claves de apariencia del catálogo publicado.',
    ],
    costs: 'Ninguno. No consume energía ni moneda.',
    privacy:
      'El origen y la apariencia son datos del personaje. No incluyen correo, teléfono ni nombre legal.',
    commonErrors: [
      'invalid_origin: la provincia o el municipio no son válidos.',
      'invalid_appearance: una clave no pertenece al catálogo.',
      'onboarding_locked: la configuración ya se confirmó.',
    ],
    example:
      'Nombre «Lean», apariencia por defecto y origen La Habana / Plaza de la Revolución. El resumen muestra el territorio antes de confirmar.',
    version: '1.0.0',
    updatedAt: '2026-12-10',
  },
  {
    id: 'perfil',
    title: 'Perfil público',
    purpose: 'Mostrar u ocultar biografía, ciudad, provincia, ocupación y avatar.',
    requirements: ['Sesión válida en el mundo del personaje.'],
    costs: 'Ninguno.',
    privacy:
      'Cada campo tiene visibilidad independiente. Los campos ocultos no se devuelven en el perfil público.',
    commonErrors: [
      'profile_version_conflict: otra sesión guardó antes; recarga antes de editar.',
      'invalid_profile: algún valor no cumple la longitud permitida.',
    ],
    example: 'Biografía visible, ocupación oculta y avatar visible.',
    version: '1.0.0',
    updatedAt: '2026-12-10',
  },
  {
    id: 'inventario',
    title: 'Inventario',
    purpose: 'Consultar las unidades que el servidor reconoce para el personaje.',
    requirements: ['Sesión válida.'],
    costs: 'Solo lectura en esta fase.',
    privacy: 'Solo se muestran productos y cantidades del propio personaje.',
    commonErrors: ['account_not_found: la cartera del personaje no está disponible.'],
    example: 'Aceite, 2 unidades, unidad «litro».',
    version: '1.0.0',
    updatedAt: '2026-12-10',
  },
  {
    id: 'debates',
    title: 'Debates',
    purpose: 'Leer y publicar conversaciones sobre el juego.',
    requirements: ['Leer: sin sesión. Publicar: sesión verificada.'],
    costs: 'Ninguno.',
    privacy:
      'El autor se muestra con su nombre visible de personaje. No se publican correos ni identificadores internos.',
    commonErrors: [
      'rate_limited: límite de publicaciones por hora.',
      'debate_locked: el debate está cerrado.',
      'too_many_links: el cuerpo supera el número de enlaces permitido.',
    ],
    example: 'Debate en «Mundo» sobre el estado del catálogo territorial.',
    version: '1.0.0',
    updatedAt: '2026-12-10',
  },
  {
    id: 'sugerencias',
    title: 'Sugerencias',
    purpose: 'Proponer mejoras y consultar su ciclo de estados.',
    requirements: ['Sesión verificada.'],
    costs: 'Ninguno.',
    privacy:
      'Privadas por defecto. Solo se publican con consentimiento explícito, que puede retirarse.',
    commonErrors: [
      'suggestion_own_vote: no puedes votar tu propia propuesta.',
      'suggestion_not_public: la propuesta no es pública.',
    ],
    example: 'Sugerencia de categoría «accesibilidad» con consentimiento público.',
    version: '1.0.0',
    updatedAt: '2026-12-10',
  },
  {
    id: 'reportes',
    title: 'Reportes',
    purpose: 'Comunicar errores, problemas de acceso o conducta inapropiada.',
    requirements: ['Sesión verificada.'],
    costs: 'Ninguno.',
    privacy:
      'Privados. No se publican. El seguimiento usa un código opaco; el reporte no guarda correo ni teléfono.',
    commonErrors: ['rate_limited: límite de reportes por hora.'],
    example: 'Reporte de categoría «visual» con pasos y resultado esperado.',
    version: '1.0.0',
    updatedAt: '2026-12-10',
  },
  {
    id: 'estado',
    title: 'Estado del servicio',
    purpose: 'Consultar disponibilidad de API, base de datos, migraciones y servicios.',
    requirements: ['Ninguno: es público.'],
    costs: 'Ninguno.',
    privacy: 'Solo agregados técnicos; no expone conexiones ni identificadores.',
    commonErrors: [
      'degraded: algún componente no está listo.',
      'unavailable: la base de datos no responde.',
    ],
    example: 'API operativa, base de datos operativa, migraciones al día.',
    version: '1.0.0',
    updatedAt: '2026-12-10',
  },
];

export interface RuleSection {
  readonly id: string;
  readonly title: string;
  readonly items: readonly string[];
}

export const RULES: readonly RuleSection[] = [
  {
    id: 'convivencia',
    title: 'Convivencia',
    items: [
      'Trata a las demás personas con respeto. No se toleran insultos, acoso ni amenazas.',
      'No publiques datos personales de otras personas, ni los tuyos: correo, teléfono, dirección o documentos.',
      'No suplantes la identidad de otra persona ni de un miembro del equipo.',
    ],
  },
  {
    id: 'contenido',
    title: 'Contenido',
    items: [
      'Escribe en español o inglés; el resto de idiomas puede quedar sin moderación.',
      'No publiques contenido sexual explícito, violento o ilegal.',
      'No hagas spam ni publiques enlaces masivos.',
      'Marca las sugerencias como públicas solo si aceptas que se muestren con tu nombre de personaje.',
    ],
  },
  {
    id: 'juego',
    title: 'Juego limpio',
    items: [
      'No intentes alterar saldos, posiciones, energía ni permisos desde el cliente.',
      'No automatices acciones para obtener ventajas.',
      'No compartas cuentas ni credenciales.',
    ],
  },
  {
    id: 'seguridad',
    title: 'Seguridad',
    items: [
      'Reporta vulnerabilidades de forma privada mediante «Reportar».',
      'No publiques pruebas de concepto con datos reales de otras personas.',
      'El equipo nunca te pedirá tu contraseña.',
    ],
  },
  {
    id: 'moderacion',
    title: 'Moderación',
    items: [
      'La moderación puede ocultar, bloquear o retirar contenido que incumpla estas reglas.',
      'Los reportes son privados y se revisan por el equipo autorizado.',
      'Las decisiones de moderación se comunican por el estado del reporte, no en público.',
    ],
  },
];

export const GLOSSARY: ReadonlyArray<{ term: string; definition: string }> = [
  {
    term: 'Personaje',
    definition: 'Identidad jugable asociada a una cuenta. Es el jugador dentro del mundo.',
  },
  {
    term: 'Zona de prueba',
    definition: 'Barrio ficticio usado para validar el movimiento y la persistencia.',
  },
  {
    term: 'Catálogo territorial',
    definition: '184 registros administrativos de Cuba. No contiene geometría, límites ni barrios.',
  },
  {
    term: 'Ledger',
    definition: 'Libro contable de doble entrada que registra cada movimiento económico.',
  },
  {
    term: 'CUP',
    definition: 'Moneda ficticia del juego inspirada en el peso cubano. No tiene valor real.',
  },
  {
    term: 'Presencia',
    definition:
      'Actividad reciente de una sesión válida. No es lo mismo que una sesión sin caducar.',
  },
];

export const HELP_CATEGORIES = [
  {
    id: 'cuenta',
    title: 'Cuenta y acceso',
    text: 'Registro, verificación, inicio de sesión y recuperación.',
    to: '/documentacion#cuenta',
  },
  {
    id: 'personaje',
    title: 'Personaje',
    text: 'Nombre, apariencia, origen, perfil e inventario.',
    to: '/documentacion#personaje',
  },
  {
    id: 'mundo',
    title: 'Mundo y territorios',
    text: 'Qué está jugable y qué es solo registro administrativo.',
    to: '/mundo',
  },
  {
    id: 'comunidad',
    title: 'Comunidad',
    text: 'Debates, sugerencias, reportes y reglas.',
    to: '/comunidad',
  },
  {
    id: 'tecnico',
    title: 'Problemas técnicos',
    text: 'Errores de red, sesión caducada y correo no disponible.',
    to: '/preguntas-frecuentes',
  },
  {
    id: 'privacidad',
    title: 'Privacidad y seguridad',
    text: 'Qué datos se guardan y cuáles nunca se publican.',
    to: '/reglas',
  },
] as const;
