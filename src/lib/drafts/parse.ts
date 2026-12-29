import type { DraftFields } from './fields';

// Turns a spoken sentence into draft fields without any outside service. It only
// fills what it clearly recognises (English, with common Marathi / Hindi keywords);
// everything stays editable and the user reviews it before saving.

const DIGITS: Record<string, string> = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

const AMOUNT = String.raw`(?:rs\.?|rupees|₹|रुपये|रुपए)?\s*([\d,]+(?:\.\d+)?)\s*(thousand|hazar|hajar|हजार|हज़ार|lakh|lac|लाख|k\b)?`;
const GAP = String.raw`(?:\s+(?:amount|is|of|will be|for|rs|rupees|आहे|है|per month|a month))*\s*[:=-]?\s*`;
// A name or address runs until the next thing the speaker mentions.
const STOP = String.raw`(?=\s*(?:[,.;\n]|$|\b(?:and|owner|landlord|licensor|tenant|licensee|property|address|rent|monthly|deposit|security|maintenance|duration|period|for|lock|notice|start|starting|from|mobile|phone|number|pin|pincode)\b|मालक|भाडेकरू|किरायेदार|भाडे|किराया|डिपॉझिट|डिपॉजिट|अनामत|पत्ता|पता|कालावधी|मोबाईल|मोबाइल))`;

function amount(text: string, keys: string): number | undefined {
  const m = new RegExp(`(?:${keys})${GAP}${AMOUNT}`, 'iu').exec(text);
  if (!m) return undefined;
  const base = Number(m[1].replace(/,/g, ''));
  const unit = (m[2] || '').toLowerCase();
  const x = /lakh|lac|लाख/.test(unit) ? 100_000 : unit ? 1000 : 1;
  const v = Math.round(base * x);
  return Number.isFinite(v) ? v : undefined;
}

function words(text: string, keys: string): string | undefined {
  const m = new RegExp(`(?:${keys})\\s*(?:name|नाव|नाम|चे नाव|का नाम)?\\s*(?:is|आहे|है|:|-)?\\s+(.{2,80}?)${STOP}`, 'iu').exec(text);
  const v = m?.[1].trim();
  return v && !/^\d+$/.test(v) ? v : undefined;
}

function mobileAfter(text: string, keys: string): string | undefined {
  const m = new RegExp(`(?:${keys})[^.;\\n]{0,60}?(?:mobile|phone|number|मोबाईल|मोबाइल)[^\\d]{0,15}((?:\\d[\\s-]?){10})`, 'iu').exec(text);
  const d = m?.[1].replace(/\D/g, '');
  return d && /^[6-9]\d{9}$/.test(d) ? d : undefined;
}

export function parseSpokenDraft(raw: string): DraftFields {
  const text = raw.replace(/[०-९]/g, (c) => DIGITS[c]).replace(/\s+/g, ' ').trim();
  const owner = 'owner|landlord|licensor|मालकाचे|मालक|मालिक';
  const tenant = 'tenant|licensee|भाडेकरूचे|भाडेकरू|किरायेदार';
  const out: DraftFields = {
    ownerName: words(text, owner),
    tenantName: words(text, tenant),
    ownerMobile: mobileAfter(text, owner),
    tenantMobile: mobileAfter(text, tenant),
    monthlyRent: amount(text, 'monthly rent|rent|भाडे|किराया'),
    securityDeposit: amount(text, 'security deposit|deposit|डिपॉझिट|डिपॉजिट|अनामत'),
    maintenanceAmount: amount(text, 'maintenance|मेंटेनन्स|मेंटेनेंस'),
  };
  const lock = /(?:lock[\s-]?in(?:\s+period)?)\D{0,12}(\d{1,2})\s*(?:months?|महिने|महीने)/iu.exec(text);
  if (lock) out.lockInMonths = Number(lock[1]);
  const rest = lock ? text.replace(lock[0], ' ') : text;
  const months = /(\d{1,2})\s*(?:months?|महिने|महिन्यां|महीने)/iu.exec(rest);
  const years = /(\d)\s*(?:years?|वर्षे|वर्ष|साल)/iu.exec(rest);
  const d = months ? Number(months[1]) : years ? Number(years[1]) * 12 : 0;
  if (d >= 1 && d <= 60) out.durationMonths = d;
  const notice = /notice\D{0,15}(\d{1,3})\s*days?/iu.exec(text);
  if (notice) out.noticePeriodDays = Number(notice[1]);
  const pin = /(?:pin\s?code|pin|पिन\s?कोड|पिनकोड)\D{0,8}([1-9]\d{2}\s?\d{3})(?!\d)/iu.exec(text);
  if (pin) out.pinCode = pin[1].replace(/\s/g, '');
  const addr = /(?:property address|property|address|पत्ता|पता)\s*(?:is|at|आहे|है|:|-)?\s+(.{5,200}?)(?=\s*(?:[.;\n]|$|\b(?:rent|monthly|deposit|security|duration|owner|tenant|pin\s?code|for \d)\b|भाडे|किराया|डिपॉझिट|मालक|भाडेकरू))/iu.exec(text);
  if (addr) out.propertyAddress = addr[1].replace(/[,\s]+$/, '');
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as DraftFields;
}
