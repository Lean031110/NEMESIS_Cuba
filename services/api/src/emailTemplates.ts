/**
 * Plantillas transaccionales de NÉMESIS CUBA.
 *
 * Se generan aquí, fuera de las rutas, para que el contenido HTML y el texto
 * alternativo se prueben sin depender del transporte. Los estilos van en línea
 * y no se carga ninguna imagen ni fuente remota: el mensaje debe entenderse en
 * Gmail, Outlook y clientes que bloquean recursos externos.
 */

export interface RenderedEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const COLORS = {
  page: '#06181b',
  card: '#0d2f33',
  cardAlt: '#103a3d',
  cream: '#f4ead5',
  sage: '#a8c3b8',
  muted: '#7f9e95',
  terracotta: '#c96a4a',
  coral: '#e07a5f',
  turquoise: '#4fb3b0',
  border: '#245056',
} as const;

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function appLink(appOrigin: string, pathname: string, token: string): string {
  const base = appOrigin.replace(/\/+$/, '');
  return `${base}${pathname}?token=${encodeURIComponent(token)}`;
}

function formatExpiry(ttlMs: number): string {
  const hours = Math.max(1, Math.round(ttlMs / (60 * 60 * 1_000)));
  return hours === 1 ? '1 hora' : `${hours} horas`;
}

interface TemplateInput {
  readonly subject: string;
  readonly preheader: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly intro: readonly string[];
  readonly ctaLabel: string;
  readonly link: string;
  readonly expiry: string;
  readonly security: string;
}

function renderTemplate(input: TemplateInput): RenderedEmail {
  const link = escapeHtml(input.link);
  const paragraphs = input.intro
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:${COLORS.cream};">${escapeHtml(
          paragraph,
        )}</p>`,
    )
    .join('');

  const text = [
    'NÉMESIS CUBA',
    '',
    input.title,
    '',
    ...input.intro,
    '',
    `${input.ctaLabel}:`,
    input.link,
    '',
    input.expiry,
    '',
    input.security,
    '',
    'Si el botón no funciona, copia y pega el enlace de arriba en tu navegador.',
    '',
    'Este es un mensaje automático. No respondas a este correo.',
    'NÉMESIS CUBA — Tu vida. Tu barrio. Tu historia.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark light" />
    <meta name="supported-color-schemes" content="dark light" />
    <title>${escapeHtml(input.subject)}</title>
    <style>
      @media (max-width: 600px) {
        .nc-shell { padding: 20px 12px !important; }
        .nc-card { padding: 28px 20px !important; }
        .nc-title { font-size: 26px !important; line-height: 1.2 !important; }
        .nc-button { display: block !important; width: 100% !important; box-sizing: border-box !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:${COLORS.page};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(
      input.preheader,
    )}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.page};">
      <tr>
        <td class="nc-shell" align="center" style="padding:36px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
            <tr>
              <td style="padding:0 0 18px;text-align:center;">
                <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:4px;font-weight:700;color:${COLORS.terracotta};text-transform:uppercase;">NÉMESIS</div>
                <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;letter-spacing:8px;font-weight:700;color:${COLORS.cream};text-transform:uppercase;line-height:1.1;">CUBA</div>
                <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:1px;color:${COLORS.muted};padding-top:6px;">Tu vida. Tu barrio. Tu historia.</div>
              </td>
            </tr>
            <tr>
              <td class="nc-card" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:14px;padding:40px 36px;font-family:Arial,Helvetica,sans-serif;">
                <div style="font-size:12px;letter-spacing:2px;font-weight:700;color:${COLORS.turquoise};text-transform:uppercase;padding-bottom:12px;">${escapeHtml(
                  input.eyebrow,
                )}</div>
                <h1 class="nc-title" style="margin:0 0 18px;font-size:30px;line-height:1.25;font-weight:700;color:${COLORS.cream};">${escapeHtml(
                  input.title,
                )}</h1>
                ${paragraphs}
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 22px;">
                  <tr>
                    <td align="center" bgcolor="${COLORS.terracotta}" style="border-radius:8px;">
                      <a class="nc-button" href="${link}" style="display:inline-block;padding:15px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(
                        input.ctaLabel,
                      )}</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:${COLORS.sage};">Si el botón no funciona, copia y pega este enlace en tu navegador:</p>
                <p style="margin:0 0 22px;font-size:13px;line-height:1.6;word-break:break-all;color:${COLORS.turquoise};">${link}</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.cardAlt};border-left:3px solid ${COLORS.terracotta};border-radius:6px;">
                  <tr>
                    <td style="padding:14px 16px;font-family:Arial,Helvetica,sans-serif;">
                      <p style="margin:0 0 6px;font-size:13px;line-height:1.6;color:${COLORS.cream};"><strong>Caducidad:</strong> ${escapeHtml(
                        input.expiry,
                      )}</p>
                      <p style="margin:0;font-size:13px;line-height:1.6;color:${COLORS.sage};">${escapeHtml(
                        input.security,
                      )}</p>
                    </td>
                  </tr>
                </table>
                <p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:${COLORS.muted};">Este es un mensaje automático. No respondas a este correo.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 8px 0;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:${COLORS.muted};">
                NÉMESIS CUBA · Simulador de vida persistente<br />
                Si no reconoces esta operación, no hagas clic en el enlace.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject: input.subject, text, html };
}

export function renderVerificationEmail(
  appOrigin: string,
  token: string,
  ttlMs: number,
): RenderedEmail {
  const link = appLink(appOrigin, '/verificar-correo', token);
  return renderTemplate({
    subject: 'NÉMESIS CUBA — verifica tu correo',
    preheader: 'Confirma tu correo para activar tu cuenta en NÉMESIS CUBA.',
    eyebrow: 'Activa tu cuenta',
    title: 'Tu historia empieza aquí',
    intro: [
      'Gracias por crear tu cuenta en NÉMESIS CUBA. Confirma que este correo es tuyo para activar el acceso al mundo.',
      'Cuando lo verifiques, podrás configurar tu personaje y entrar al juego.',
    ],
    ctaLabel: 'Verificar mi correo',
    link,
    expiry: `Este enlace caduca en ${formatExpiry(ttlMs)} y solo puede usarse una vez.`,
    security:
      'Si no creaste una cuenta en NÉMESIS CUBA, ignora este mensaje: no se activará ninguna cuenta.',
  });
}

export function renderPasswordResetEmail(
  appOrigin: string,
  token: string,
  ttlMs: number,
): RenderedEmail {
  const link = appLink(appOrigin, '/restablecer', token);
  return renderTemplate({
    subject: 'NÉMESIS CUBA — restablecer contraseña',
    preheader: 'Crea una contraseña nueva para recuperar tu cuenta de NÉMESIS CUBA.',
    eyebrow: 'Recupera tu cuenta',
    title: 'Crea una contraseña nueva',
    intro: [
      'Recibimos una solicitud para restablecer la contraseña de tu cuenta en NÉMESIS CUBA.',
      'Tu contraseña actual no ha cambiado todavía. Para elegir una nueva, usa el botón de abajo.',
    ],
    ctaLabel: 'Crear contraseña nueva',
    link,
    expiry: `Este enlace caduca en ${formatExpiry(ttlMs)} y solo puede usarse una vez.`,
    security:
      'Si no pediste el cambio, ignora este correo: tu contraseña actual sigue siendo válida. Al cambiarla se cerrarán todas tus sesiones abiertas.',
  });
}
