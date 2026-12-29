import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { AGREEMENT_STAGES, CHANNELS, DOCUMENT_KINDS, EXECUTIVE_DOC_KINDS, EXPENSE_CATEGORIES, NOTIFICATION_EVENTS } from '@/lib/constants';

/* ------------------------------ Activity log ------------------------------ */
// Per-enquiry history shown to customers (filtered), agents and admins.
const ActivitySchema = new Schema(
  {
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', required: true, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorRole: { type: String, enum: ['customer', 'agent', 'admin', 'system'], required: true },
    action: { type: String, required: true },
    fromStatus: String,
    toStatus: String,
    note: { type: String, maxlength: 1000 },
    internal: { type: Boolean, default: false }, // hidden from customers
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const Activity: Model<InferSchemaType<typeof ActivitySchema>> = models.Activity || model('Activity', ActivitySchema);

/* -------------------------------- Audit log ------------------------------- */
// Security-relevant actions across the system (admin changes, logins, approvals).
const AuditLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorRole: String,
    actorName: String,
    action: { type: String, required: true, index: true },
    entity: { type: String, required: true },
    entityId: String,
    meta: { type: Schema.Types.Mixed },
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
AuditLogSchema.index({ createdAt: -1 });
export const AuditLog: Model<InferSchemaType<typeof AuditLogSchema>> = models.AuditLog || model('AuditLog', AuditLogSchema);

/* -------------------------------- Documents ------------------------------- */
const DocumentSchema = new Schema(
  {
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', index: true },
    ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true }, // e.g. agent profile photo
    kind: { type: String, enum: [...DOCUMENT_KINDS, ...EXECUTIVE_DOC_KINDS, 'agent_photo'], required: true },
    originalName: { type: String, required: true, maxlength: 200 },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true },
    storageDriver: { type: String, enum: ['local', 's3'], required: true },
    storageKey: { type: String, required: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByRole: { type: String, required: true },
    note: { type: String, maxlength: 300 },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export const DocumentFile: Model<InferSchemaType<typeof DocumentSchema>> = models.Document || model('Document', DocumentSchema);

/* ------------------------------ Notifications ----------------------------- */
const NotificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', index: true },
    event: { type: String, enum: NOTIFICATION_EVENTS, required: true },
    channel: { type: String, enum: CHANNELS, required: true },
    to: String, // mobile / email for external channels
    title: { type: String, required: true },
    body: { type: String, required: true },
    link: String,
    // sent = provider confirmed (2xx + message id), delivered = stored in-app,
    // failed = provider error, skipped = channel disabled / not configured.
    status: { type: String, enum: ['queued', 'sent', 'delivered', 'failed', 'skipped'], required: true, index: true },
    providerMessageId: String,
    error: { type: String, maxlength: 1000 },
    attempts: { type: Number, default: 0 },
    readAt: Date,
  },
  { timestamps: true },
);
NotificationSchema.index({ userId: 1, channel: 1, readAt: 1, createdAt: -1 });
export const Notification: Model<InferSchemaType<typeof NotificationSchema>> =
  models.Notification || model('Notification', NotificationSchema);

/* ---------------------------- Agreement templates -------------------------- */
const TemplateSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, maxlength: 500 },
    state: { type: String, trim: true, maxlength: 80 }, // e.g. Maharashtra
    agreementType: { type: String, enum: ['leave_and_license', 'rent_agreement'], default: 'leave_and_license' },
    // Plain text with {{placeholders}}; paragraphs separated by blank lines.
    // "## Heading" lines become headings in the PDF. Never rendered as HTML.
    body: { type: String, required: true, maxlength: 100_000 },
    version: { type: Number, default: 1 },
    legalReviewStatus: { type: String, enum: ['pending_legal_review', 'approved'], default: 'pending_legal_review' },
    reviewedBy: String,
    reviewedAt: Date,
    active: { type: Boolean, default: true },
    isDefault: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export const AgreementTemplate: Model<InferSchemaType<typeof TemplateSchema>> =
  models.AgreementTemplate || model('AgreementTemplate', TemplateSchema);

/* -------------------------------- Agreements ------------------------------ */
const AgreementSchema = new Schema(
  {
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', required: true, unique: true },
    templateId: { type: Schema.Types.ObjectId, ref: 'AgreementTemplate' },
    templateVersion: Number,
    templateLegalStatus: String,
    stage: { type: String, enum: AGREEMENT_STAGES, default: 'draft' },
    details: {
      ownerName: String,
      ownerAge: Number,
      ownerAddress: String,
      ownerMobile: String,
      ownerIdType: String,
      ownerIdNumberMasked: String,
      tenantName: String,
      tenantAge: Number,
      tenantAddress: String,
      tenantMobile: String,
      tenantIdType: String,
      tenantIdNumberMasked: String,
      propertyAddress: String,
      propertyType: String,
      monthlyRent: Number,
      securityDeposit: Number,
      durationMonths: Number,
      startDate: Date,
      rentDueDay: Number,
      noticePeriodDays: Number,
      lockInMonths: Number,
      escalationPercent: Number,
      maintenanceAmount: Number,
      maintenanceBy: { type: String, enum: ['owner', 'tenant', 'shared'] },
      permittedUse: String,
      additionalTerms: { type: String, maxlength: 5000 },
      witness1: String,
      witness2: String,
    },
    preparedDocId: { type: Schema.Types.ObjectId, ref: 'Document' },
    signedDocId: { type: Schema.Types.ObjectId, ref: 'Document' },
    eStampDocId: { type: Schema.Types.ObjectId, ref: 'Document' },
    registrationDocId: { type: Schema.Types.ObjectId, ref: 'Document' },
    eStampReference: String,
    registrationReference: String,
    history: [
      {
        stage: String,
        action: String,
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        byRole: String,
        at: { type: Date, default: Date.now },
        note: String,
        _id: false,
      },
    ],
  },
  { timestamps: true },
);
export const Agreement: Model<InferSchemaType<typeof AgreementSchema>> = models.Agreement || model('Agreement', AgreementSchema);

/* ------------------------------ Service pricing --------------------------- */
const PricingSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9_]{2,40}$/ },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, maxlength: 500 },
    price: { type: Number, required: true, min: 0 },
    mrp: { type: Number, min: 0 }, // optional list price, shown struck through when higher
    // Government charges (stamp duty, registration fee) vary by rent & state;
    // mark such lines as "starting from" so the customer is not misled.
    priceNote: { type: String, maxlength: 200 },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
export const ServicePricing: Model<InferSchemaType<typeof PricingSchema>> =
  models.ServicePricing || model('ServicePricing', PricingSchema);

/* ------------------------------ Agent payouts ----------------------------- */
// An agent asks for earned commission; an admin transfers it outside the portal
// and records the reference. No money moves through this application.
const PayoutSchema = new Schema(
  {
    agentId: { type: Schema.Types.ObjectId, ref: 'AgentProfile', required: true },
    amount: { type: Number, required: true, min: 1 },
    upiId: { type: String, required: true, trim: true, maxlength: 100 },
    status: { type: String, enum: ['requested', 'paid', 'rejected'], default: 'requested', index: true },
    reference: { type: String, maxlength: 120 },
    note: { type: String, maxlength: 300 },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedAt: Date,
  },
  { timestamps: true },
);
PayoutSchema.index({ agentId: 1, createdAt: -1 });
// At most one open request per agent, so a balance can never be requested twice.
PayoutSchema.index({ agentId: 1 }, { name: 'one_open_request', unique: true, partialFilterExpression: { status: 'requested' } });
export const Payout: Model<InferSchemaType<typeof PayoutSchema>> = models.Payout || model('Payout', PayoutSchema);

/* --------------------------------- Drafts --------------------------------- */
// Agreement details captured from a document, by voice or by typing, before
// (or during) a visit. Applied to an enquiry's agreement when it is used.
const DraftSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: ['customer', 'agent', 'admin'], required: true },
    source: { type: String, enum: ['image', 'voice', 'manual'], required: true },
    fields: { type: Schema.Types.Mixed, default: {} }, // validated by lib/drafts/fields.ts
    transcript: { type: String, maxlength: 5000 },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document' },
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry' }, // set once used
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
DraftSchema.index({ userId: 1, createdAt: -1 });
export const Draft: Model<InferSchemaType<typeof DraftSchema>> = models.Draft || model('Draft', DraftSchema);

/* ------------------------------- Attendance ------------------------------- */
// One row per executive and India-time day. Hours come from the Online switch.
const AttendanceSchema = new Schema(
  {
    agentId: { type: Schema.Types.ObjectId, ref: 'AgentProfile', required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, enum: ['present', 'leave'], default: 'present' },
    firstInAt: Date,
    lastOutAt: Date,
    openSince: { type: Date, default: null },
    minutes: { type: Number, default: 0 },
    note: { type: String, maxlength: 300 },
  },
  { timestamps: true },
);
AttendanceSchema.index({ agentId: 1, day: 1 }, { unique: true });
AttendanceSchema.index({ day: 1, status: 1 });
export const Attendance: Model<InferSchemaType<typeof AttendanceSchema>> = models.Attendance || model('Attendance', AttendanceSchema);

/* -------------------------------- Expenses -------------------------------- */
const ExpenseSchema = new Schema(
  {
    day: { type: Date, required: true, index: true },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 1 },
    note: { type: String, trim: true, maxlength: 300 },
    agentId: { type: Schema.Types.ObjectId, ref: 'AgentProfile' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export const Expense: Model<InferSchemaType<typeof ExpenseSchema>> = models.Expense || model('Expense', ExpenseSchema);

/* ---------------------------------- OTPs ---------------------------------- */
const OtpSchema = new Schema(
  {
    mobile: { type: String, required: true, index: true },
    purpose: { type: String, enum: ['register', 'login', 'enquiry'], required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    verifiedAt: Date,
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
OtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });
export const OtpCode: Model<InferSchemaType<typeof OtpSchema>> = models.OtpCode || model('OtpCode', OtpSchema);

/* ------------------------------- Rate limits ------------------------------ */
const RateLimitSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RateLimit: Model<InferSchemaType<typeof RateLimitSchema>> = models.RateLimit || model('RateLimit', RateLimitSchema);

/* -------------------------------- API cache ------------------------------- */
// Google Maps responses (autocomplete, geocode, routes) to control API costs.
const ApiCacheSchema = new Schema({
  key: { type: String, required: true, unique: true },
  value: { type: Schema.Types.Mixed },
  expiresAt: { type: Date, required: true },
});
ApiCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const ApiCache: Model<InferSchemaType<typeof ApiCacheSchema>> = models.ApiCache || model('ApiCache', ApiCacheSchema);

/* --------------------------------- Counters ------------------------------- */
const CounterSchema = new Schema({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } });
export const Counter: Model<{ _id: string; seq: number }> = models.Counter || model('Counter', CounterSchema);

/* --------------------------------- Settings ------------------------------- */
// A single document (_id: 'system'). Defaults live in lib/settings.ts.
const SettingsSchema = new Schema(
  {
    _id: { type: String, default: 'system' },
    data: { type: Schema.Types.Mixed, default: {} },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
);
export const Settings: Model<{ _id: string; data: Record<string, unknown>; updatedBy?: unknown }> =
  models.Settings || model('Settings', SettingsSchema);
