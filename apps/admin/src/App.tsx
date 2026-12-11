import { Card, PageLayout, Section } from '../../../packages/design-system';
import { ADMIN_ID, AUTH_NOTE } from './lib/version';

/**
 * Esqueleto del Dashboard de administración. Superficie separada con rutas y
 * permisos propios; MFA obligatorio y RBAC llegan en la Fase B (doc 48 §9).
 */
export default function App() {
  return (
    <PageLayout
      title="NÉMESIS CUBA — Administración"
      subtitle="Consola interna · acceso restringido"
    >
      <Section title="Estado del panel">
        <Card>
          <p>
            Superficie <code>{ADMIN_ID}</code> en construcción. {AUTH_NOTE}
          </p>
        </Card>
      </Section>
    </PageLayout>
  );
}
