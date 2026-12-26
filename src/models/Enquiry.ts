import { Schema, model, models, type Model, type Types } from 'mongoose';
import { ENQUIRY_STATUSES, PROPERTY_TYPES, VISIT_SLOTS } from '@/lib/constants';

const PointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true }, // [lng, lat]
  },
  { _id: false },
);

const PartySchema = new Schema(
  {
    name: { type: String, trim: true, maxlength: 120 },
    mobile: { type: String, trim: true, maxlength: 15 },
    email: { type: String, trim: true, lowercase: true, maxlength: 200 },
    address: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const OfferSchema = new Schema(
  {
    agentId: { type: Schema.Types.ObjectId, ref: 'AgentProfile', required: true },
    round: { type: Number, required: true },
    distanceKm: Number, // straight-line
    drivingDistanceKm: Number,
    etaMinutes: Number,
    notifiedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    response: { type: String, enum: ['pending', 'accepted', 'rejected', 'expired', 'withdrawn'], default: 'pending' },
    respondedAt: Date,
    reason: { type: String, maxlength: 300 },
  },
  { _id: false },
);

const EnquirySchema = new Schema(
  {
    enquiryId: { type: String, required: true, unique: true }, // e.g. RA261218-0007
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Client-generated key: a double-submitted form never creates a second enquiry.
    idempotencyKey: { type: String, required: true },
    customer: { type: PartySchema, required: true },
    property: {
      address: { type: String, required: true, trim: true, maxlength: 500 },
      area: { type: String, trim: true, maxlength: 120 },
      city: { type: String, required: true, trim: true, maxlength: 120 },
      pinCode: { type: String, required: true, trim: true },
      type: { type: String, enum: PROPERTY_TYPES, required: true },
      location: { type: PointSchema, required: true },
      locationSource: { type: String, enum: ['gps', 'search', 'map', 'manual'], default: 'map' },
    },
    customerRole: { type: String, enum: ['owner', 'tenant', 'agent_of_party'], default: 'tenant' },
    owner: { type: PartySchema, default: {} },
    tenant: { type: PartySchema, default: {} },
    terms: {
      durationMonths: { type: Number, required: true, min: 1, max: 60 },
      monthlyRent: { type: Number, required: true, min: 0 },
      securityDeposit: { type: Number, required: true, min: 0 },
      startDate: { type: Date, required: true },
    },
    requiredServices: { type: [String], default: [] }, // ServicePricing codes
    preferredVisit: {
      date: { type: Date, required: true },
      slot: { type: String, enum: VISIT_SLOTS, required: true },
    },
    instructions: { type: String, trim: true, maxlength: 2000 },
    status: { type: String, enum: ENQUIRY_STATUSES, required: true, default: 'pending_assignment', index: true },
    assignedAgentId: { type: Schema.Types.ObjectId, ref: 'AgentProfile', default: null, index: true },
    assignedAt: Date,
    assignment: {
      // Bumped on every change to offers: round changes are conditional on it
      // (optimistic concurrency), so concurrent sweeps / rejections never clobber.
      rev: { type: Number, default: 0 },
      round: { type: Number, default: 0 },
      roundExpiresAt: { type: Date, index: true },
      offers: { type: [OfferSchema], default: [] },
      excludedAgentIds: { type: [Schema.Types.ObjectId], default: [] },
      // Agent picked by the customer: `preferred` until the offer goes out, then `requested`.
      preferredAgentId: { type: Schema.Types.ObjectId, default: null },
      requestedAgentId: { type: Schema.Types.ObjectId, default: null },
      mode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
      lastRunAt: Date,
      note: String,
    },
    eta: {
      minutes: Number,
      distanceKm: Number,
      source: { type: String, enum: ['routes_api', 'estimate'] },
      computedAt: Date,
    },
    tracking: {
      active: { type: Boolean, default: false },
      startedAt: Date,
      stoppedAt: Date,
      location: { type: PointSchema, default: undefined },
      accuracyM: Number,
      updatedAt: Date,
    },
    pricing: {
      items: [{ code: String, name: String, price: Number, _id: false }],
      total: { type: Number, default: 0 },
    },
    payment: {
      status: { type: String, enum: ['unpaid', 'paid', 'waived'], default: 'unpaid' },
      amount: Number,
      method: { type: String, enum: ['cash', 'upi', 'card', 'bank_transfer', 'other'] },
      reference: { type: String, maxlength: 120 },
      recordedAt: Date,
      recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    commission: {
      ratePercent: Number,
      amount: Number,
    },
    feedback: {
      rating: { type: Number, min: 1, max: 5 },
      comment: { type: String, maxlength: 1000 },
      byRole: { type: String, enum: ['customer', 'agent'] },
      at: Date,
    },
    cancellation: {
      by: { type: String, enum: ['customer', 'admin', 'system'] },
      reason: { type: String, maxlength: 500 },
      at: Date,
    },
    timeline: {
      acceptedAt: Date,
      onTheWayAt: Date,
      arrivedAt: Date,
      startedAt: Date,
      preparedAt: Date,
      signedAt: Date,
      completedAt: Date,
      cancelledAt: Date,
    },
    // Challan + registered agreement hand-over: back office -> agent -> customer.
    delivery: {
      sentAt: Date,
      acknowledgedAt: Date,
      outForDeliveryAt: Date,
      deliveredAt: Date,
    },
    renewalReminderAt: Date,
    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

EnquirySchema.index({ customerId: 1, idempotencyKey: 1 }, { unique: true });
EnquirySchema.index({ 'property.location': '2dsphere' });
EnquirySchema.index({ 'property.pinCode': 1, status: 1 });
EnquirySchema.index({ 'property.city': 1 });
EnquirySchema.index({ 'customer.mobile': 1 });
EnquirySchema.index({ 'assignment.offers.agentId': 1, status: 1 });
EnquirySchema.index({ createdAt: -1 });

type Point = { type: 'Point'; coordinates: number[] };
type Party = { name?: string; mobile?: string; email?: string; address?: string };
export interface Offer {
  agentId: Types.ObjectId;
  round: number;
  distanceKm?: number;
  drivingDistanceKm?: number;
  etaMinutes?: number;
  notifiedAt: Date;
  expiresAt: Date;
  response: 'pending' | 'accepted' | 'rejected' | 'expired' | 'withdrawn';
  respondedAt?: Date;
  reason?: string;
}

/** Plain (lean) shape of an enquiry document. */
export interface EnquiryDoc {
  _id: Types.ObjectId;
  enquiryId: string;
  customerId: Types.ObjectId;
  idempotencyKey: string;
  customer: { name: string; mobile: string; email?: string; address?: string };
  property: {
    address: string;
    area?: string;
    city: string;
    pinCode: string;
    type: string;
    location: Point;
    locationSource?: string;
  };
  customerRole?: string;
  owner?: Party;
  tenant?: Party;
  terms: { durationMonths: number; monthlyRent: number; securityDeposit: number; startDate: Date };
  requiredServices: string[];
  preferredVisit: { date: Date; slot: string };
  instructions?: string;
  status: string;
  assignedAgentId?: Types.ObjectId | null;
  assignedAt?: Date | null;
  assignment: {
    rev: number;
    round: number;
    roundExpiresAt?: Date | null;
    offers: Offer[];
    excludedAgentIds: Types.ObjectId[];
    preferredAgentId?: Types.ObjectId | null;
    requestedAgentId?: Types.ObjectId | null;
    mode?: string;
    lastRunAt?: Date;
    note?: string;
  };
  eta?: { minutes?: number; distanceKm?: number; source?: string; computedAt?: Date };
  tracking?: { active?: boolean; startedAt?: Date; stoppedAt?: Date; location?: Point; accuracyM?: number; updatedAt?: Date };
  pricing?: { items: { code: string; name: string; price: number }[]; total: number };
  payment?: { status?: string; amount?: number; method?: string; reference?: string; recordedAt?: Date; recordedBy?: Types.ObjectId };
  commission?: { ratePercent?: number; amount?: number };
  feedback?: { rating?: number; comment?: string; byRole?: string; at?: Date };
  cancellation?: { by?: string; reason?: string; at?: Date };
  timeline?: Partial<Record<'acceptedAt' | 'onTheWayAt' | 'arrivedAt' | 'startedAt' | 'preparedAt' | 'signedAt' | 'completedAt' | 'cancelledAt', Date>>;
  delivery?: { sentAt?: Date; acknowledgedAt?: Date; outForDeliveryAt?: Date; deliveredAt?: Date };
  renewalReminderAt?: Date;
  isDemo?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const Enquiry = (models.Enquiry || model('Enquiry', EnquirySchema)) as unknown as Model<EnquiryDoc>;
