import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../env';

// External delivery providers behind one interface. Each returns a result that
// reflects what the provider actually said: `sent` only with a 2xx response and
// a provider message id. Missing credentials → `skipped` (never a fake success).

export type ProviderResult =
  | { status: 'sent'; providerMessageId: string }
  | { status: 'failed'; error: string }
  | { status: 'skipped'; error: string };

export interface OutboundMessage {
  to: string; // 10-digit mobile or email address
  title: string;
  body: string;
  link?: string;
}

const TIMEOUT_MS = 10_000;

/** WhatsApp template parameters may not contain newlines, tabs or >4 spaces. */
function waParam(s: string, max = 900): string {
  return s.replace(/[\n\r\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, max) || '-';
}

/* -------------------------------- WhatsApp -------------------------------- */
export async function sendWhatsApp(m: OutboundMessage): Promise<ProviderResult> {
  const w = env.whatsapp;
  if (!w.configured) return { status: 'skipped', error: 'WhatsApp Cloud API is not configured' };
  // Business-initiated messages must use an approved template. The template set in
  // WHATSAPP_TEMPLATE_NAME is expected to have two body variables: {{1}} title, {{2}} message.
  return waPost({
    messaging_product: 'whatsapp',
    to: `91${m.to}`,
    type: 'template',
    template: {
      name: w.templateName,
      language: { code: w.templateLang },
      components: [{ type: 'body', parameters: [{ type: 'text', text: waParam(m.title, 200) }, { type: 'text', text: waParam(m.link ? `${m.body} ${m.link}` : m.body) }] }],
    },
  });
}

export async function sendWhatsAppOtp(mobile: string, code: string): Promise<ProviderResult> {
  const w = env.whatsapp;
  if (!w.otpConfigured) return { status: 'skipped', error: 'WhatsApp OTP template is not configured' };
  return waPost({
    messaging_product: 'whatsapp',
    to: `91${mobile}`,
    type: 'template',
    template: {
      name: w.otpTemplateName,
      language: { code: w.templateLang },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
      ],
    },
  });
}

async function waPost(payload: unknown): Promise<ProviderResult> {
  const w = env.whatsapp;
  try {
    const res = await fetch(`https://graph.facebook.com/${w.apiVersion}/${w.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    const id = json.messages?.[0]?.id;
    if (res.ok && id) return { status: 'sent', providerMessageId: id };
    return { status: 'failed', error: json.error?.message || `WhatsApp HTTP ${res.status}` };
  } catch (e) {
    return { status: 'failed', error: `WhatsApp request failed: ${(e as Error).message}` };
  }
}

/* ----------------------------------- SMS ---------------------------------- */
export async function sendSms(m: OutboundMessage): Promise<ProviderResult> {
  const s = env.sms;
  if (!s.configured) return { status: 'skipped', error: 'SMS provider is not configured' };
  const text = `${m.title}: ${m.body}${m.link ? ` ${m.link}` : ''}`.slice(0, 600);
  if (s.provider === 'msg91') {
    // MSG91 Flow API with a DLT-approved template whose variables are named var1 (title) and var2 (message).
    return msg91Post('https://control.msg91.com/api/v5/flow', {
      template_id: s.msg91TemplateId,
      short_url: '0',
      recipients: [{ mobiles: `91${m.to}`, var1: m.title.slice(0, 30), var2: m.body.slice(0, 120) }],
    });
  }
  return twilioSend(m.to, text);
}

export async function sendSmsOtp(mobile: string, code: string): Promise<ProviderResult> {
  const s = env.sms;
  if (!s.otpConfigured) return { status: 'skipped', error: 'SMS OTP is not configured' };
  if (s.provider === 'msg91') {
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('template_id', s.msg91OtpTemplateId!);
    url.searchParams.set('mobile', `91${mobile}`);
    url.searchParams.set('otp', code);
    return msg91Post(url.toString(), {});
  }
  return twilioSend(mobile, `Your verification code is ${code}. It expires in 10 minutes. Do not share it with anyone.`);
}

async function msg91Post(url: string, body: unknown): Promise<ProviderResult> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { authkey: env.sms.msg91AuthKey!, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as { type?: string; message?: string; request_id?: string };
    if (res.ok && json.type === 'success') return { status: 'sent', providerMessageId: String(json.request_id || json.message || 'msg91') };
    return { status: 'failed', error: json.message || `MSG91 HTTP ${res.status}` };
  } catch (e) {
    return { status: 'failed', error: `MSG91 request failed: ${(e as Error).message}` };
  }
}

async function twilioSend(mobile: string, text: string): Promise<ProviderResult> {
  const s = env.sms;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${s.twilioSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${s.twilioSid}:${s.twilioToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: `+91${mobile}`, From: s.twilioFrom!, Body: text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (res.ok && json.sid) return { status: 'sent', providerMessageId: json.sid };
    return { status: 'failed', error: json.message || `Twilio HTTP ${res.status}` };
  } catch (e) {
    return { status: 'failed', error: `Twilio request failed: ${(e as Error).message}` };
  }
}

/* ---------------------------------- Email --------------------------------- */
let transport: Transporter | null = null;

export async function sendEmail(m: OutboundMessage): Promise<ProviderResult> {
  const e = env.email;
  if (!e.configured) return { status: 'skipped', error: 'SMTP email is not configured' };
  try {
    transport ||= nodemailer.createTransport({
      host: e.host,
      port: e.port,
      secure: e.secure,
      auth: e.user ? { user: e.user, pass: e.pass } : undefined,
      connectionTimeout: TIMEOUT_MS,
    });
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
    const info = await transport.sendMail({
      from: e.from,
      to: m.to,
      subject: m.title,
      text: `${m.body}${m.link ? `\n\n${m.link}` : ''}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a"><h2 style="color:#0f766e">${esc(m.title)}</h2><p>${esc(m.body)}</p>${
        m.link ? `<p><a href="${esc(m.link)}" style="color:#0f766e">Open in portal</a></p>` : ''
      }</div>`,
    });
    if (info.accepted && info.accepted.length > 0 && info.messageId) return { status: 'sent', providerMessageId: info.messageId };
    return { status: 'failed', error: `SMTP rejected recipient(s): ${(info.rejected || []).join(', ')}` };
  } catch (err) {
    return { status: 'failed', error: `SMTP error: ${(err as Error).message}` };
  }
}
