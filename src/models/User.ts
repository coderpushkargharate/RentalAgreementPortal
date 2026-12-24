import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { ADMIN_ROLES, ROLES } from '@/lib/constants';

// One collection for every person who can sign in: customers, service agents and
// admin staff. Agent-specific data lives in AgentProfile (1:1 by userId).
const UserSchema = new Schema(
  {
    role: { type: String, enum: ROLES, required: true, index: true },
    adminRole: { type: String, enum: ADMIN_ROLES },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    // Indian mobile numbers normalised to 10 digits (see lib/validation.ts).
    mobile: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true, maxlength: 200 },
    passwordHash: { type: String, required: true, select: false },
    mobileVerified: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'disabled'], default: 'active', index: true },
    // Bumped on password change / forced sign-out: older session tokens stop working.
    tokenVersion: { type: Number, default: 0 },
    address: { type: String, trim: true, maxlength: 500 },
    lastLoginAt: Date,
    isDemo: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// A mobile / email identifies one account per role (a person may be both a
// customer and an agent with the same number). Soft-deleted rows keep their slot.
UserSchema.index({ role: 1, mobile: 1 }, { unique: true });
UserSchema.index({ role: 1, email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });

export type UserDoc = InferSchemaType<typeof UserSchema> & { _id: import('mongoose').Types.ObjectId };
export const User: Model<InferSchemaType<typeof UserSchema>> = models.User || model('User', UserSchema);
