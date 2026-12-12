import type { JSX } from 'react';
import { Link } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { FEATURES, PROJECT } from '../../content/site';
import { Badge, Card } from '../../ui';
import { ActionPair, Callout, PageHero, Section, StateBadge } from '../components/content';

const SYSTEMS = [
  {
    id: 'necesidades',
    title: 'Necesidades y vida cotidiana',
    state: 'available' as const,
    text: 'Energía, hambre y ánimo se leen del servidor. La hora y la siesta usan el reloj de Cuba. Descansar es una acción autoritativa, no un cálculo del cliente.',
  },
  {
    id: 'trabajo',
    title: 'Trabajo y profesiones',
    state: 'partial' as const,
    text: 'El núcleo lúdico registra misiones y recompensas. Las profesiones jugables con horario, sueldo y lugar de trabajo aún no tienen superficie en el portal.',
  },
  {
    id: 'economia',
    title: 'Economía ficticia',
    state: 'partial' as const,
    text: 'Existe un ledger de doble entrada, CADECA, mercado estatal y transferencias. La interfaz económica completa y el historial de movimientos están pendientes.',
  },
  {
    id: 'vivienda',
    title: 'Vivienda',
    state: 'planned' as const,
    text: 'El diseño y parte del contrato económico existen. No hay todavía compra, alquiler, mudanza ni energía del hogar jugables.',
  },
  {
    id: 'transporte',
    title: 'Transporte',
    state: 'planned' as const,
    text: 'Guaguas, almendrones y bicicletas están en la dirección artística y en el diseño de mundo. No hay viaje entre municipios implementado.',
  },
  {
    id: 'servicios',
    title: 'Servicios',
    state: 'planned' as const,
    text: 'Bodegas, cafeterías, paradas y terminales forman parte del diseño urbano. Su interacción jugable no está publicada.',
  },
  {
    id: 'negocios',
    title: 'Negocios',
    state: 'planned' as const,
    text: 'Revolico y el mercado estatal existen en el backend; abrir un negocio propio requiere contratos de local, licencia y empleados.',
  },
  {
    id: 'social',
    title: 'Relaciones sociales',
    state: 'partial' as const,
    text: 'Amistad bilateral, bloqueo, visitas y perfiles públicos están implementados en el servidor. La superficie de teléfono y el chat en el navegador aún no forman parte de esta entrega.',
  },
  {
    id: 'eventos',
    title: 'Eventos y actividades',
    state: 'planned' as const,
    text: 'El calendario público está vacío a propósito. No se muestran eventos ni inscripciones sin un contrato que pueda confirmarlas.',
  },
  {
    id: 'evolucion',
    title: 'Evolución del mundo',
    state: 'partial' as const,
    text: 'El kernel registra eventos del mundo y decisiones de NPC. El mundo no cambia todavía a escala nacional: la experiencia está limitada a una zona de prueba.',
  },
];

export function GameInfoPage(): JSX.Element {
  return (
    <div className="portal-page">
      <PageHero
        eyebrow="El juego"
        title="Vivir dentro de NÉMESIS"
        lead={PROJECT.description}
        actions={
          <ActionPair
            primary={{ to: ROUTES.register, label: 'Crear cuenta' }}
            secondary={{ to: ROUTES.world, label: 'Ver territorios' }}
          />
        }
        meta={
          <>
            <Badge tone="warning">{PROJECT.phase}</Badge>
            <span>{PROJECT.fictionalEconomy}</span>
          </>
        }
      />

      <Section
        eyebrow="La experiencia"
        title="Una vida, no una partida"
        description="Tu personaje tiene un nombre, un origen y una situación. El mundo conserva lo que haces: dónde estás, qué llevas, cómo te encuentras y con quién te relacionas."
      >
        <div className="two-column">
          <Card>
            <h3>Qué significa vivir dentro</h3>
            <p>
              Entras al barrio con tu personaje. Te mueves, descansas, consultas tu estado y tus
              pertenencias. Cada acción relevante pasa por el servidor, que valida energía,
              distancia, permisos y saldos.
            </p>
            <p>
              No hay una pantalla que «finja» el mundo: si una función no existe, aparece como
              planificada y no como un botón decorativo.
            </p>
          </Card>
          <Card>
            <h3>Creación del personaje</h3>
            <p>
              El registro crea un personaje inicial con tu nombre de usuario. La configuración
              inicial permite ajustar el nombre visible, la apariencia y la provincia de origen.
            </p>
            <p>
              Después de confirmar, esos datos quedan bloqueados. Un cambio posterior requiere un
              contrato nuevo y una decisión de producto.
            </p>
            <Link to={ROUTES.onboarding}>Ir a la configuración inicial →</Link>
          </Card>
        </div>
      </Section>

      <Section
        eyebrow="Sistemas"
        title="Qué está disponible y qué viene después"
        description="Cada sistema declara su estado. «Parcial» significa que existe en el backend pero no tiene una experiencia completa en el portal."
        tone="sunken"
      >
        <ul className="system-list">
          {SYSTEMS.map((system) => (
            <li key={system.id} className="system-row">
              <div className="system-row__head">
                <h3>{system.title}</h3>
                <StateBadge state={system.state} />
              </div>
              <p>{system.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        eyebrow="Ficha técnica"
        title="Lo que el servidor decide"
        description="El cliente presenta; el servidor es la autoridad."
      >
        <ul className="plain-list">
          <li>Posición, velocidad, tiempo transcurrido, límites y colisiones.</li>
          <li>Versión optimista e idempotencia de cada intención de movimiento.</li>
          <li>Identidad del personaje: sale de la sesión, nunca del cuerpo de la petición.</li>
          <li>Saldos, precios, energía e inventario.</li>
          <li>Permisos de publicación, moderación y administración.</li>
        </ul>
        <Callout tone="info" title="Alcance actual:">
          una zona de prueba llamada «Barrio Primer Encuentro». No es el mapa nacional y su
          geometría no representa un lugar real.
        </Callout>
      </Section>

      <Section eyebrow="Comparativa" title="Funciones del proyecto" tone="sunken">
        <ul className="feature-grid">
          {FEATURES.map((feature) => (
            <li className="feature-card" key={feature.id}>
              <div className="feature-card__head">
                <h3>{feature.title}</h3>
                <StateBadge state={feature.state} />
              </div>
              <p>{feature.summary}</p>
              <p className="muted">{feature.evidence}</p>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
