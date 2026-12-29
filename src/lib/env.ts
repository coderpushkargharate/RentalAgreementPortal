// Central, typed access to environment variables (server-side only unless the
// name starts with NEXT_PUBLIC_). Nothing here invents a credential: every
// provider reports "not configured" when its variables are missing, and the
// features that depend on it degrade gracefully.

function str(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export const env = {
  get mongoUri() {
    return str('MONGODB_URI');
  },
  get mongoDb() {
    return str('MONGODB_DB') || 'rental_agreement_portal';
  },
  get appUrl() {
    return (str('APP_URL') || str('NEXT_PUBLIC_APP_URL') || 'http://localhost:3000').replace(/\/$/, '');
  },
  get authSecret() {
    const s = str('AUTH_SECRET');
    if (!s || s.length < 32) throw new Error('AUTH_SECRET must be set to a random string of at least 32 characters.');
    return s;
  },
  get isProd() {
    return process.env.NODE_ENV === 'production';
  },
  get cookieSecure() {
    // Secure cookies need HTTPS. Allow an explicit override for local `next start`.
    const o = str('COOKIE_SECURE');
    if (o) return o === 'true';
    return process.env.NODE_ENV === 'production' && this.appUrl.startsWith('https://');
  },
  get googleBrowserKey() {
    return str('NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY');
  },
  get googleServerKey() {
    return str('GOOGLE_MAPS_SERVER_KEY');
  },
  get cronSecret() {
    return str('CRON_SECRET');
  },
  whatsapp: {
    get token() { return str('WHATSAPP_ACCESS_TOKEN'); },
    get phoneNumberId() { return str('WHATSAPP_PHONE_NUMBER_ID'); },
    get apiVersion() { return str('WHATSAPP_API_VERSION') || 'v21.0'; },
    get templateName() { return str('WHATSAPP_TEMPLATE_NAME'); },
    get templateLang() { return str('WHATSAPP_TEMPLATE_LANG') || 'en'; },
    get otpTemplateName() { return str('WHATSAPP_OTP_TEMPLATE_NAME'); },
    get configured() { return Boolean(this.token && this.phoneNumberId && this.templateName); },
    get otpConfigured() { return Boolean(this.token && this.phoneNumberId && this.otpTemplateName); },
  },
  sms: {
    get provider() { return (str('SMS_PROVIDER') || 'none').toLowerCase() as 'msg91' | 'twilio' | 'none'; },
    get msg91AuthKey() { return str('MSG91_AUTH_KEY'); },
    get msg91TemplateId() { return str('MSG91_TEMPLATE_ID'); },
    get msg91OtpTemplateId() { return str('MSG91_OTP_TEMPLATE_ID'); },
    get twilioSid() { return str('TWILIO_ACCOUNT_SID'); },
    get twilioToken() { return str('TWILIO_AUTH_TOKEN'); },
    get twilioFrom() { return str('TWILIO_FROM_NUMBER'); },
    get configured() {
      if (this.provider === 'msg91') return Boolean(this.msg91AuthKey && this.msg91TemplateId);
      if (this.provider === 'twilio') return Boolean(this.twilioSid && this.twilioToken && this.twilioFrom);
      return false;
    },
    get otpConfigured() {
      if (this.provider === 'msg91') return Boolean(this.msg91AuthKey && this.msg91OtpTemplateId);
      if (this.provider === 'twilio') return this.configured;
      return false;
    },
  },
  email: {
    get host() { return str('SMTP_HOST'); },
    get port() { return Number(str('SMTP_PORT') || 587); },
    get secure() { return str('SMTP_SECURE') === 'true'; },
    get user() { return str('SMTP_USER'); },
    get pass() { return str('SMTP_PASS'); },
    get from() { return str('EMAIL_FROM'); },
    get configured() { return Boolean(this.host && this.from); },
  },
  // Optional online payments. Without both keys the customer pays the executive directly.
  razorpay: {
    get keyId() { return str('RAZORPAY_KEY_ID'); },
    get keySecret() { return str('RAZORPAY_KEY_SECRET'); },
    get configured() { return Boolean(this.keyId && this.keySecret); },
  },
  // Optional: reads uploaded agreements / ID papers into draft fields.
  get anthropicKey() {
    return str('ANTHROPIC_API_KEY');
  },
  storage: {
    get driver() { return (str('STORAGE_DRIVER') || 'local').toLowerCase() as 'local' | 's3'; },
    get localDir() { return str('STORAGE_LOCAL_DIR') || './storage/uploads'; },
    get s3Bucket() { return str('S3_BUCKET'); },
    get s3Region() { return str('S3_REGION') || 'auto'; },
    get s3Endpoint() { return str('S3_ENDPOINT'); },
    get s3AccessKeyId() { return str('S3_ACCESS_KEY_ID'); },
    get s3SecretAccessKey() { return str('S3_SECRET_ACCESS_KEY'); },
  },
  get otpChannel() {
    return (str('OTP_CHANNEL') || 'none').toLowerCase() as 'none' | 'sms' | 'whatsapp';
  },
};

/** True when an OTP provider is fully configured for the selected channel. */
export function otpProviderReady(): boolean {
  if (env.otpChannel === 'sms') return env.sms.otpConfigured;
  if (env.otpChannel === 'whatsapp') return env.whatsapp.otpConfigured;
  return false;
}
