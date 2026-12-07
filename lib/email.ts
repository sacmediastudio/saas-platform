// Envío de correos transaccionales. Usa Resend (https://resend.com) si hay
// una API key configurada — es el proveedor más simple de dejar andando:
// cuenta gratis, sin tarjeta, ~5 minutos de setup.
//
// SI NO HAY API KEY CONFIGURADA (RESEND_API_KEY en las variables de
// entorno), el contenido del correo se imprime en los logs del servidor
// en vez de enviarse real. Esto mantiene el flujo funcional para
// probar/desarrollar, pero NO es seguro para producción real con
// usuarios reales — configura RESEND_API_KEY antes de lanzar.

async function sendEmail(to: string, subject: string, html: string, logFallback: string) {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.log(`\n[EMAIL NO CONFIGURADO] ${logFallback}\n`);
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || "Zertoo <onboarding@resend.dev>",
      to,
      subject,
      html,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`Error enviando email ("${subject}"):`, res.status, body);
    // No lanzamos error: preferimos que la acción real (signup, booking)
    // no falle solo porque el correo no salió.
  }
}

export async function sendVerificationEmail(to: string, code: string, businessName: string) {
  await sendEmail(
    to,
    `Tu código de verificación: ${code}`,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">Hola,</p>
        <p style="font-size: 14px; color: #343233;">
          Usa este código para verificar tu cuenta de <strong>${businessName}</strong> en Zertoo:
        </p>
        <p style="font-size: 32px; font-weight: 800; letter-spacing: 4px; color: #002D09; margin: 24px 0;">
          ${code}
        </p>
        <p style="font-size: 12px; color: #888;">Este código expira en 15 minutos.</p>
      </div>
    `,
    `Código de verificación para ${to}: ${code}\nConfigura RESEND_API_KEY para enviar correos reales. Ver lib/email.ts.`
  );
}

export async function sendOrderVerificationEmail(to: string, code: string, businessName: string, language: string) {
  const en = language === "en";
  await sendEmail(
    to,
    en ? `Your verification code: ${code}` : `Tu código de verificación: ${code}`,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">
          ${en ? `Use this code to confirm your delivery order at <strong>${businessName}</strong>:` : `Usa este código para confirmar tu pedido a domicilio en <strong>${businessName}</strong>:`}
        </p>
        <p style="font-size: 32px; font-weight: 800; letter-spacing: 4px; color: #002D09; margin: 24px 0;">
          ${code}
        </p>
        <p style="font-size: 12px; color: #888;">${en ? "This code expires in 15 minutes." : "Este código expira en 15 minutos."}</p>
      </div>
    `,
    `Código de verificación de pedido para ${to}: ${code}\nConfigura RESEND_API_KEY para enviar correos reales. Ver lib/email.ts.`
  );
}

export function generateVerificationCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function sendEmailChangeVerification(to: string, code: string, businessName: string) {
  await sendEmail(
    to,
    `Tu código para confirmar el nuevo correo: ${code}`,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">Hola,</p>
        <p style="font-size: 14px; color: #343233;">
          Pediste cambiar el correo de acceso de tu cuenta de <strong>${businessName}</strong> en Zertoo a esta dirección.
          Usa este código para confirmarlo:
        </p>
        <p style="font-size: 32px; font-weight: 800; letter-spacing: 4px; color: #002D09; margin: 24px 0;">
          ${code}
        </p>
        <p style="font-size: 12px; color: #888;">
          Este código expira en 15 minutos. Si no pediste este cambio, ignora este correo — tu cuenta sigue
          usando el correo anterior hasta que confirmes acá.
        </p>
      </div>
    `,
    `Código para confirmar cambio de correo a ${to}: ${code}\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

export async function sendLoyaltyAccountVerificationEmail(to: string, code: string) {
  await sendEmail(
    to,
    `Tu código para ver tus sellos: ${code}`,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">Hola,</p>
        <p style="font-size: 14px; color: #343233;">
          Usa este código en Zertoo Eats para ver tus tarjetas de sellos de todos los negocios:
        </p>
        <p style="font-size: 32px; font-weight: 800; letter-spacing: 4px; color: #002D09; margin: 24px 0;">
          ${code}
        </p>
        <p style="font-size: 12px; color: #888;">Este código expira en 15 minutos.</p>
      </div>
    `,
    `Código para ver tus sellos en Zertoo Eats: ${code}\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Código de 6 dígitos de la cuenta de Zertoo Eats (registro y "olvidé mi
// contraseña") — la app manda el idioma elegido por la persona.
export async function sendEatsAccountCodeEmail(
  to: string,
  code: string,
  purpose: "verify" | "reset",
  name: string | null,
  language: string
) {
  const en = language === "en";
  const greeting = name ? (en ? `Hi ${escapeHtml(name)},` : `Hola ${escapeHtml(name)},`) : en ? "Hi," : "Hola,";
  const intro =
    purpose === "verify"
      ? en
        ? "Use this code to activate your Zertoo Eats account:"
        : "Usa este código para activar tu cuenta de Zertoo Eats:"
      : en
        ? "Use this code to reset your Zertoo Eats password:"
        : "Usa este código para restablecer tu contraseña de Zertoo Eats:";
  const subject =
    purpose === "verify"
      ? en
        ? `Your Zertoo Eats verification code: ${code}`
        : `Tu código de verificación de Zertoo Eats: ${code}`
      : en
        ? `Your Zertoo Eats password reset code: ${code}`
        : `Tu código para restablecer la contraseña de Zertoo Eats: ${code}`;
  await sendEmail(
    to,
    subject,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">${greeting}</p>
        <p style="font-size: 14px; color: #343233;">${intro}</p>
        <p style="font-size: 32px; font-weight: 800; letter-spacing: 4px; color: #002D09; margin: 24px 0;">
          ${code}
        </p>
        <p style="font-size: 12px; color: #888;">${en ? "This code expires in 15 minutes. If you didn't request it, ignore this email." : "Este código expira en 15 minutos. Si no lo pediste, ignora este correo."}</p>
      </div>
    `,
    `Código de Zertoo Eats para ${to}: ${code}\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

export async function sendPasswordResetEmail(to: string, resetUrl: string, userName: string) {
  await sendEmail(
    to,
    "Recupera tu contraseña de Zertoo",
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">Hola ${userName},</p>
        <p style="font-size: 14px; color: #343233;">
          Pediste cambiar tu contraseña. Haz clic en el botón de abajo para elegir una nueva —
          este link expira en 1 hora.
        </p>
        <a href="${resetUrl}" style="display: inline-block; background: #E7FF00; color: #002D09; font-weight: 700; font-size: 14px; padding: 12px 24px; border-radius: 999px; text-decoration: none; margin: 20px 0;">
          Elegir nueva contraseña
        </a>
        <p style="font-size: 12px; color: #888;">
          Si no pediste esto, ignora este correo — tu contraseña actual sigue funcionando igual.
        </p>
      </div>
    `,
    `Recupera tu contraseña: ${resetUrl}\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

export async function sendStaffInviteEmail(params: {
  to: string;
  staffName: string;
  businessName: string;
  setPasswordUrl: string;
}) {
  const { to, staffName, businessName, setPasswordUrl } = params;
  await sendEmail(
    to,
    `Te invitaron a ${businessName} en Zertoo`,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">Hola ${staffName},</p>
        <p style="font-size: 14px; color: #343233;">
          El dueño de <strong>${businessName}</strong> te agregó como parte del equipo en Zertoo.
          Haz clic en el botón de abajo para elegir tu contraseña y empezar — este link expira en 1 hora.
        </p>
        <a href="${setPasswordUrl}" style="display: inline-block; background: #E7FF00; color: #002D09; font-weight: 700; font-size: 14px; padding: 12px 24px; border-radius: 999px; text-decoration: none; margin: 20px 0;">
          Elegir mi contraseña
        </a>
        <p style="font-size: 12px; color: #888;">
          Si no esperabas este correo, puedes ignorarlo con confianza.
        </p>
      </div>
    `,
    `Te invitaron a ${businessName} en Zertoo. Elegí tu contraseña acá: ${setPasswordUrl}\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

export async function sendBookingConfirmationEmail(params: {
  to: string;
  customerName: string;
  businessName: string;
  serviceName: string;
  datetime: Date;
  contactPhone?: string | null;
  timezone: string;
}) {
  const { to, customerName, businessName, serviceName, datetime, contactPhone, timezone } = params;
  // Sin especificar timeZone acá, esto formatea en la zona horaria del
  // SERVIDOR (Railway, UTC) — el mismo bug que ya corregimos en el
  // calendario del dashboard, pero se nos había quedado este lugar.
  const formattedDate = datetime.toLocaleDateString("es", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: timezone,
  });
  const formattedTime = datetime.toLocaleTimeString("es", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  });

  await sendEmail(
    to,
    `Tu cita en ${businessName} está confirmada`,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">Hola ${customerName},</p>
        <p style="font-size: 14px; color: #343233;">
          Tu cita en <strong>${businessName}</strong> quedó confirmada:
        </p>
        <div style="background: #F7F8F4; border-radius: 12px; padding: 16px; margin: 20px 0;">
          <p style="font-size: 15px; font-weight: 700; color: #002D09; margin: 0 0 4px;">${serviceName}</p>
          <p style="font-size: 14px; color: #343233; margin: 0; text-transform: capitalize;">${formattedDate}</p>
          <p style="font-size: 14px; color: #343233; margin: 4px 0 0;">${formattedTime}</p>
        </div>
        ${contactPhone ? `<p style="font-size: 13px; color: #888;">¿Necesitas reprogramar? Contacta al negocio: ${contactPhone}</p>` : ""}
      </div>
    `,
    `Confirmación de cita para ${to}: ${serviceName} el ${formattedDate} a las ${formattedTime}.\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

export async function sendLoyaltyRewardEmail(params: {
  to: string;
  customerName: string;
  businessName: string;
  reward: string;
  stamps: number;
}) {
  const { to, customerName, businessName, reward, stamps } = params;

  await sendEmail(
    to,
    `¡Ganaste un premio en ${businessName}!`,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">Hola ${customerName},</p>
        <p style="font-size: 14px; color: #343233;">
          ¡Completaste ${stamps} visitas en <strong>${businessName}</strong> y ganaste tu premio!
        </p>
        <div style="background: #E7FF00; border-radius: 12px; padding: 16px; margin: 20px 0; text-align: center;">
          <p style="font-size: 16px; font-weight: 700; color: #002D09; margin: 0;">${reward}</p>
        </div>
        <p style="font-size: 13px; color: #888;">Muéstrale este correo al negocio en tu próxima visita para reclamarlo.</p>
      </div>
    `,
    `${customerName} ganó un premio en ${businessName}: ${reward}\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

/** El código del premio (o el recordatorio de que está por vencer). */
export async function sendRewardCodeEmail(params: {
  to: string;
  customerName: string | null;
  businessName: string;
  reward: string;
  description: string | null;
  imageUrl: string | null;
  code: string;
  expiresAt: Date;
  timezone: string;
  language: string;
  reminder: boolean;
}) {
  const en = params.language === "en";
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const until = new Intl.DateTimeFormat(en ? "en-US" : "es-419", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: params.timezone,
  }).format(params.expiresAt);
  const business = esc(params.businessName);
  const subject = params.reminder
    ? en
      ? `Your reward at ${params.businessName} expires soon`
      : `Tu premio en ${params.businessName} está por vencer`
    : en
      ? `You earned a reward at ${params.businessName}!`
      : `¡Ganaste un premio en ${params.businessName}!`;
  const intro = params.reminder
    ? en
      ? `You still have a reward waiting at <strong>${business}</strong>.`
      : `Todavía tienes un premio esperándote en <strong>${business}</strong>.`
    : en
      ? `You completed your stamp card at <strong>${business}</strong>.`
      : `Completaste tu tarjeta de sellos en <strong>${business}</strong>.`;
  const image = params.imageUrl
    ? `<img src="${esc(params.imageUrl)}" alt="" width="372" style="width: 100%; border-radius: 12px; margin: 0 0 12px;" />`
    : "";

  await sendEmail(
    params.to,
    subject,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">${en ? "Hi" : "Hola"}${params.customerName ? ` ${esc(params.customerName)}` : ""},</p>
        <p style="font-size: 14px; color: #343233;">${intro}</p>
        ${image}
        <p style="font-size: 18px; font-weight: 700; color: #002D09; margin: 0 0 4px;">${esc(params.reward)}</p>
        ${params.description ? `<p style="font-size: 13px; color: #666; margin: 0;">${esc(params.description)}</p>` : ""}
        <div style="background: #E7FF00; border-radius: 12px; padding: 16px; margin: 20px 0; text-align: center;">
          <p style="font-size: 12px; color: #002D09; margin: 0 0 4px;">${en ? "Your code" : "Tu código"}</p>
          <p style="font-size: 28px; font-weight: 700; letter-spacing: 3px; color: #002D09; margin: 0; font-family: monospace;">${params.code}</p>
        </div>
        <p style="font-size: 14px; color: #343233;">${
          en ? "Show this code at the register." : "Muestra este código en la caja."
        }</p>
        <p style="font-size: 13px; color: #888;">${
          en ? `Single use. Valid until ${until}.` : `Se usa una sola vez. Válido hasta el ${until}.`
        }</p>
      </div>
    `,
    `Premio en ${params.businessName} para ${params.to}: ${params.reward}. Código ${params.code}, válido hasta ${until}.\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

/**
 * Correo de campaña de marketing (admin de Zertoo) — a diferencia de
 * los demás correos de este archivo, el asunto y el cuerpo son texto
 * libre que escribe el admin, no una plantilla fija. Siempre incluye
 * un link de baja al final (obligatorio para este tipo de envío).
 */
export async function sendCampaignEmail(params: {
  to: string;
  subject: string;
  bodyHtml: string;
  unsubscribeUrl: string;
}) {
  await sendEmail(
    params.to,
    params.subject,
    `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #343233;">
        <div style="font-size: 14px; line-height: 1.6;">${params.bodyHtml}</div>
        <p style="font-size: 11px; color: #999; margin-top: 32px; border-top: 1px solid #eee; padding-top: 12px;">
          Recibiste este correo porque interactuaste con este negocio en Zertoo.
          <a href="${params.unsubscribeUrl}" style="color: #999;">Darme de baja</a>
        </p>
      </div>
    `,
    `Campaña para ${params.to}: ${params.subject}\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

export async function sendOrderConfirmationEmail(params: {
  to: string;
  customerName: string;
  businessName: string;
  fulfillment: "PICKUP" | "DELIVERY";
  items: { name: string; price: number; quantity: number }[];
  total: number;
  currency: string;
}) {
  const fulfillmentLabel = params.fulfillment === "PICKUP" ? "Retiras en el local" : "Te lo llevamos (delivery)";
  const itemsHtml = params.items
    .map(
      (i) =>
        `<tr><td style="padding:4px 0;">${i.quantity}x ${i.name}</td><td style="padding:4px 0; text-align:right;">${formatMoney(i.price * i.quantity, params.currency)}</td></tr>`
    )
    .join("");

  await sendEmail(
    params.to,
    `Tu pedido en ${params.businessName} fue recibido`,
    `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #343233;">Hola ${params.customerName},</p>
        <p style="font-size: 14px; color: #343233;">
          Tu pedido en <strong>${params.businessName}</strong> fue recibido. ${fulfillmentLabel}.
        </p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px; color: #343233;">
          ${itemsHtml}
        </table>
        <p style="font-size: 15px; font-weight: 700; color: #002D09; border-top: 1px solid #eee; padding-top: 8px;">
          Total: ${formatMoney(params.total, params.currency)}
        </p>
        <p style="font-size: 13px; color: #888;">Te avisamos cuando el negocio confirme tu pedido.</p>
      </div>
    `,
    `Pedido recibido en ${params.businessName}. Total: ${formatMoney(params.total, params.currency)}.\nConfigura RESEND_API_KEY para enviar correos reales.`
  );
}

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("es", { style: "currency", currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

// Recibo de una venta, pedido desde la app. A diferencia de sendEmail(),
// devuelve qué pasó: quien lo envía necesita saber si salió o no.
export async function sendReceiptEmail(params: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string | null;
  logFallback: string;
}): Promise<"sent" | "not_configured" | "failed"> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log(`\n[EMAIL NO CONFIGURADO] ${params.logFallback}\n`);
    return process.env.NODE_ENV === "production" ? "not_configured" : "sent";
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || "Zertoo <onboarding@resend.dev>",
        to: params.to,
        subject: params.subject,
        html: params.html,
        ...(params.replyTo ? { reply_to: params.replyTo } : {}),
      }),
    });
    if (res.ok) return "sent";
    console.error("Error enviando recibo:", res.status, await res.text().catch(() => ""));
  } catch (err) {
    console.error("Error enviando recibo:", err);
  }
  return "failed";
}

export interface PromoAlertEmail {
  to: string;
  lang: string;
  businessName: string;
  headline: string;
  title: string;
  special: boolean;
  description: string | null;
  imageUrl: string | null;
  businessUrl: string;
  unsubscribeUrl: string;
}

function promoAlertContent(p: PromoAlertEmail) {
  const en = p.lang === "en";
  const kind = p.special ? (en ? "New special" : "Nuevo especial") : en ? "New promo" : "Nueva promo";
  const business = escapeHtml(p.businessName);
  return {
    subject: `${p.businessName}: ${p.headline}`,
    html: `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px; color: #343233;">
        <p style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: ${p.special ? "#E5352B" : "#C2570A"}; margin: 0 0 4px;">${kind}</p>
        <p style="font-size: 14px; margin: 0 0 16px;">${business}</p>
        ${p.imageUrl ? `<img src="${escapeHtml(p.imageUrl)}" alt="" style="width: 100%; border-radius: 12px; margin-bottom: 16px;" />` : ""}
        <p style="font-size: 20px; font-weight: 800; color: #002D09; margin: 0 0 8px;">${escapeHtml(p.title)}</p>
        ${p.description ? `<p style="font-size: 14px; line-height: 1.6; margin: 0 0 16px;">${escapeHtml(p.description)}</p>` : ""}
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(p.businessUrl)}" style="display: inline-block; background: #E7FF00; color: #002D09; font-weight: 700; font-size: 14px; text-decoration: none; padding: 12px 24px; border-radius: 999px;">
            ${en ? "View on Zertoo Eats" : "Ver en Zertoo Eats"}
          </a>
        </p>
        <p style="font-size: 11px; color: #777; margin-top: 32px; border-top: 1px solid #eee; padding-top: 12px;">
          ${en ? `You get this email because you liked ${business} in the Zertoo Eats app.` : `Recibes este correo porque le diste me gusta a ${business} en la app Zertoo Eats.`}
          <a href="${escapeHtml(p.unsubscribeUrl)}" style="color: #777;">${en ? "Stop these emails" : "Dejar de recibir estos correos"}</a>
        </p>
      </div>
    `,
  };
}

/** Avisos de promo a quienes le dieron "me gusta" al negocio. Devuelve cuántos aceptó Resend. */
export async function sendPromoAlertEmails(alerts: PromoAlertEmail[]): Promise<number> {
  if (alerts.length === 0) return 0;
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    for (const p of alerts) {
      console.log(`\n[EMAIL NO CONFIGURADO] Aviso de promo para ${p.to}: ${promoAlertContent(p).subject}\n${p.unsubscribeUrl}\n`);
    }
    return 0;
  }

  // La API por lotes de Resend admite hasta 100 correos por llamada.
  let sent = 0;
  for (let i = 0; i < alerts.length; i += 100) {
    const batch = alerts.slice(i, i + 100);
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(
        batch.map((p) => ({
          from: process.env.RESEND_FROM_EMAIL || "Zertoo <onboarding@resend.dev>",
          to: p.to,
          ...promoAlertContent(p),
        }))
      ),
    }).catch(() => null);
    if (res?.ok) sent += batch.length;
    else console.error("No se pudieron enviar avisos de promo por correo:", res?.status, await res?.text().catch(() => ""));
  }
  return sent;
}
