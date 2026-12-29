import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { AGENT_AVAILABILITY, AGENT_VERIFICATION, EXECUTIVE_ROLES } from '@/lib/constants';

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
    /* Personnel record, managed by admins only. */
    employeeId: String, // LW-EX-1001
    hr: {
      role: { type: String, enum: EXECUTIVE_ROLES },
      branch: { type: String, trim: true, maxlength: 80 },
      reportsTo: { type: String, trim: true, maxlength: 120 },
      joiningDate: Date,
      employmentType: { type: String, enum: ['full_time', 'part_time', 'freelance'] },
      dateOfBirth: Date,
      bloodGroup: { type: String, maxlength: 5 },
      emergencyName: { type: String, trim: true, maxlength: 120 },
      emergencyMobile: { type: String, maxlength: 15 },
      permanentAddress: { type: String, trim: true, maxlength: 500 },
    },
    // Only the last four characters of any ID are stored.
    kyc: {
      aadhaarLast4: { type: String, maxlength: 4 },
      panLast4: { type: String, maxlength: 4 },
      aadhaarVerified: Boolean,
      panVerified: Boolean,
      bankVerified: Boolean,
      policeVerified: Boolean,
    },
    bank: {
      holder: { type: String, trim: true, maxlength: 120 },
      bankName: { type: String, trim: true, maxlength: 120 },
      accountLast4: { type: String, maxlength: 4 },
      ifsc: { type: String, maxlength: 11 },
      upiId: { type: String, trim: true, maxlength: 100 },
      monthlySalary: Number,
    },
    assets: { type: [{ name: { type: String, maxlength: 80 }, serial: { type: String, maxlength: 80 }, issuedAt: Date, returnedAt: Date, _id: false }], default: [] },
    isDemo: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

AgentProfileSchema.index({ baseLocation: '2dsphere' });
AgentProfileSchema.index({ employeeId: 1 }, { unique: true, partialFilterExpression: { employeeId: { $type: 'string' } } });

export type AgentProfileDoc = InferSchemaType<typeof AgentProfileSchema> & { _id: import('mongoose').Types.ObjectId };
export const AgentProfile: Model<InferSchemaType<typeof AgentProfileSchema>> =
  models.AgentProfile || model('AgentProfile', AgentProfileSchema);
