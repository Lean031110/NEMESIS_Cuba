import { useMemo, useState, type JSX } from 'react';
import { Link } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { ActionLink } from '../../app/components/ActionLink';
import { FAQ, GLOSSARY, HELP_CATEGORIES, MANUALS, RULES, TUTORIALS } from '../../content/help';
import { Badge, Card } from '../../ui';
import { Callout, EmptyBlock, PageHero, Section } from '../components/content';

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function HelpPage(): JSX.Element {
  const [term, setTerm] = useState('');
  const search = normalize(term.trim());
  const results = useMemo(() => {
    if (search === '') return null;
    return {
      faq: FAQ.filter(
        (entry) =>
          normalize(entry.question).includes(search) || normalize(entry.answer).includes(search),
      ),
      tutorials: TUTORIALS.filter(
        (entry) =>
          normalize(entry.title).includes(search) || normalize(entry.summary).includes(search),
      ),
      manuals: MANUALS.filter(
        (entry) =>
          normalize(entry.title).includes(search) || normalize(entry.purpose).includes(search),
      ),
    };
  }, [search]);

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Centro de ayuda"
        title="Academia Némesis"
        lead="Tutoriales, manuales, preguntas frecuentes y reglas. La documentación distingue lo disponible de lo planificado."
        actions={
          <>
            <ActionLink variant="primary" to={ROUTES.tutorials}>
              Empezar los tutoriales
            </ActionLink>
            <ActionLink to={ROUTES.documentation}>Ver manuales</ActionLink>
          </>
        }
      />

      <Section eyebrow="Buscar" title="¿Qué necesitas resolver?">
        <label className="help-search">
          <span className="nc-sr-only">Buscar en la ayuda</span>
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Busca «contraseña», «origen», «reporte»…"
          />
        </label>
        {results !== null && (
          <div className="help-results" aria-live="polite">
            <h3>Resultados para «{term}»</h3>
            {results.faq.length + results.tutorials.length + results.manuals.length === 0 ? (
              <EmptyBlock
                title="Sin resultados"
                text="Prueba con otra palabra o abre una categoría de abajo."
              />
            ) : (
              <>
                {results.tutorials.length > 0 && (
                  <ul>
                    {results.tutorials.map((entry) => (
                      <li key={entry.id}>
                        <Link to={`${ROUTES.tutorials}#${entry.id}`}>Tutorial · {entry.title}</Link>
                      </li>
                    ))}
                  </ul>
                )}
                {results.manuals.length > 0 && (
                  <ul>
                    {results.manuals.map((entry) => (
                      <li key={entry.id}>
                        <Link to={`${ROUTES.documentation}#${entry.id}`}>
                          Manual · {entry.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                {results.faq.length > 0 && (
                  <ul>
                    {results.faq.map((entry) => (
                      <li key={entry.id}>
                        <Link to={`${ROUTES.faq}#${entry.id}`}>FAQ · {entry.question}</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </Section>

      <Section eyebrow="Categorías" title="Explorar por tema" tone="sunken">
        <ul className="link-grid">
          {HELP_CATEGORIES.map((category) => (
            <li key={category.id}>
              <Link to={category.to}>
                <strong>{category.title}</strong>
                <span>{category.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section eyebrow="Primeros pasos" title="Tutoriales recomendados">
        <ol className="tutorial-mini">
          {TUTORIALS.slice(0, 6).map((tutorial) => (
            <li key={tutorial.id}>
              <span className="tutorial-mini__number">{tutorial.number}</span>
              <div>
                <h3>
                  <Link to={`${ROUTES.tutorials}#${tutorial.id}`}>{tutorial.title}</Link>
                </h3>
                <p>{tutorial.summary}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section eyebrow="Contacto" title="¿No encuentras la respuesta?" tone="sunken">
        <div className="two-column">
          <Card>
            <h3>Reportar un problema</h3>
            <p>
              Si algo no funciona, envía un reporte privado con pasos para reproducirlo. Recibirás
              un código de seguimiento.
            </p>
            <ActionLink to={ROUTES.report}>Ir a reportes</ActionLink>
          </Card>
          <Card>
            <h3>Estado del servicio</h3>
            <p>
              Antes de reportar una caída, comprueba si la API, la base de datos o las migraciones
              están degradadas.
            </p>
            <ActionLink to={ROUTES.status}>Ver estado</ActionLink>
          </Card>
        </div>
      </Section>
    </div>
  );
}

export function TutorialsPage(): JSX.Element {
  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Tutoriales"
        title="Aprende jugando, capítulo a capítulo"
        lead="Cada capítulo se apoya en una función real. Los capítulos planificados se marcan como tales y no se presentan como disponibles."
      />
      <ol className="tutorial-list">
        {TUTORIALS.map((tutorial) => (
          <li key={tutorial.id} id={tutorial.id} className="tutorial-card">
            <Card>
              <div className="feature-card__head">
                <div>
                  <p className="muted">Capítulo {tutorial.number}</p>
                  <h2>{tutorial.title}</h2>
                </div>
                <Badge tone={tutorial.status === 'disponible' ? 'success' : 'info'}>
                  {tutorial.status}
                </Badge>
              </div>
              <p>{tutorial.summary}</p>
              <ol className="step-list">
                {tutorial.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function DocumentationPage(): JSX.Element {
  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Documentación"
        title="Manuales de las funciones reales"
        lead="Qué es cada función, para qué sirve, qué requisitos tiene, qué información es privada y qué errores son frecuentes."
        meta={<Badge tone="info">{MANUALS.length} manuales publicados</Badge>}
      />
      <div className="doc-layout">
        <nav className="doc-toc" aria-label="Índice de manuales">
          <h2>Índice</h2>
          <ol>
            {MANUALS.map((manual) => (
              <li key={manual.id}>
                <a href={`#${manual.id}`}>{manual.title}</a>
              </li>
            ))}
          </ol>
          <p className="muted">
            Glosario: <a href="#glosario">términos del juego</a>
          </p>
        </nav>
        <div className="doc-body">
          {MANUALS.map((manual) => (
            <article key={manual.id} id={manual.id} className="doc-article">
              <h2>{manual.title}</h2>
              <p className="muted">
                Versión {manual.version} · actualizado {manual.updatedAt}
              </p>
              <h3>Qué es y para qué sirve</h3>
              <p>{manual.purpose}</p>
              <h3>Requisitos</h3>
              <ul>
                {manual.requirements.map((requirement) => (
                  <li key={requirement}>{requirement}</li>
                ))}
              </ul>
              <h3>Costes y tiempos</h3>
              <p>{manual.costs}</p>
              <h3>Privacidad</h3>
              <p>{manual.privacy}</p>
              <h3>Errores frecuentes</h3>
              <ul>
                {manual.commonErrors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
              <h3>Ejemplo de uso</h3>
              <p>{manual.example}</p>
            </article>
          ))}
          <article id="glosario" className="doc-article">
            <h2>Glosario</h2>
            <dl className="glossary">
              {GLOSSARY.map((entry) => (
                <div key={entry.term}>
                  <dt>{entry.term}</dt>
                  <dd>{entry.definition}</dd>
                </div>
              ))}
            </dl>
          </article>
        </div>
      </div>
    </div>
  );
}

export function FaqPage(): JSX.Element {
  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Preguntas frecuentes"
        title="Respuestas directas"
        lead="Cuenta, juego, comunidad, privacidad y problemas técnicos."
      />
      <div className="faq-list">
        {FAQ.map((entry) => (
          <details key={entry.id} id={entry.id} className="faq-item">
            <summary>{entry.question}</summary>
            <p>{entry.answer}</p>
            <p className="muted">Categoría: {entry.category}</p>
          </details>
        ))}
      </div>
      <Callout tone="info" title="¿Falta una pregunta?">
        Puedes proponerla en <Link to={ROUTES.suggestions}>sugerencias</Link> o reportar un problema
        de documentación en <Link to={ROUTES.report}>reportes</Link>.
      </Callout>
    </div>
  );
}

export function RulesPage(): JSX.Element {
  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Reglas"
        title="Normas comunitarias"
        lead="Publicar, responder o proponer implica aceptar estas reglas. La moderación puede retirar contenido que las incumpla."
      />
      {RULES.map((section) => (
        <Section key={section.id} eyebrow="Reglas" title={section.title}>
          <ul className="plain-list">
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Section>
      ))}
      <Section eyebrow="Consecuencias" title="Qué ocurre si se incumplen" tone="sunken">
        <ul className="plain-list">
          <li>El contenido puede ocultarse o retirarse.</li>
          <li>Un debate puede bloquearse para evitar más respuestas.</li>
          <li>Los casos de seguridad se tratan por el canal privado de reportes.</li>
        </ul>
        <ActionLink to={ROUTES.report}>Reportar una conducta</ActionLink>
      </Section>
    </div>
  );
}
