import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { AGENT_AVAILABILITY, AGENT_VERIFICATION } from '@/lib/constants';

const PointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true }, // [lng, lat]
  },
  { _id: false },
);

const AgentProfileSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    photoDocId: { type: Schema.Types.ObjectId, ref: 'Document' },
    address: { type: String, trim: true, maxlength: 500 },
    city: { type: String, trim: true, maxlength: 100 },
    // Lower-cased area / locality names and 6-digit PIN codes the agent serves.
    serviceAreas: { type: [String], default: [] },
    pinCodes: { type: [String], default: [], index: true },
    // The agent's base (home / office) location: nearest-agent search runs on this.
    baseLocation: { type: PointSchema, required: true },
    workingHours: {
      start: { type: String, default: '09:00' }, // HH:mm, IST
      end: { type: String, default: '19:00' },
      days: { type: [Number], default: [1, 2, 3, 4, 5, 6] }, // 0 = Sunday
    },
    availability: { type: String, enum: AGENT_AVAILABILITY, default: 'offline', index: true },
    verificationStatus: { type: String, enum: AGENT_VERIFICATION, default: 'pending', index: true },
    verificationNote: { type: String, maxlength: 500 },
    verifiedAt: Date,
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    // Higher priority agents are offered enquiries first among equally eligible ones.
    priority: { type: Number, default: 0, min: 0, max: 10 },
    commissionRatePercent: { type: Number, min: 0, max: 100 }, // unset = settings default
    // Live location, written only while the agent has explicitly enabled tracking
    // for an accepted enquiry (see lib/tracking.ts).
    lastLiveLocation: { type: PointSchema, default: undefined },
    lastLiveAt: Date,
    isDemo: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

AgentProfileSchema.index({ baseLocation: '2dsphere' });

export type AgentProfileDoc = InferSchemaType<typeof AgentProfileSchema> & { _id: import('mongoose').Types.ObjectId };
export const AgentProfile: Model<InferSchemaType<typeof AgentProfileSchema>> =
  models.AgentProfile || model('AgentProfile', AgentProfileSchema);
