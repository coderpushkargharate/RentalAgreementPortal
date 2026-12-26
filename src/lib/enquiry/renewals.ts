import type { PipelineStage } from 'mongoose';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import { DAY_MS, istDayStart } from '../dates';

// Last day of the term: same rule as termEnd() in lib/dates. Only signed or
// completed agreements can come up for renewal.

const withEnd: PipelineStage[] = [
  { $match: { status: { $in: ['signed', 'completed'] } } },
  { $addFields: { endDate: { $dateAdd: { startDate: '$terms.startDate', unit: 'month', amount: '$terms.durationMonths' } } } },
  // $dateAdd clamps to the month's last day; only an unclamped date moves back by one day.
  { $addFields: { endDate: { $cond: [{ $eq: [{ $dayOfMonth: '$endDate' }, { $dayOfMonth: '$terms.startDate' }] }, { $dateSubtract: { startDate: '$endDate', unit: 'day', amount: 1 } }, '$endDate'] } } },
];

export type RenewalDoc = EnquiryDoc & { endDate: Date };

/** Agreements ending between `fromDays` and `toDays` from today, soonest first. */
export function findRenewals(fromDays: number, toDays: number, limit = 200) {
  const today = istDayStart().getTime();
  return Enquiry.aggregate<RenewalDoc>([
    ...withEnd,
    { $match: { endDate: { $gte: new Date(today + fromDays * DAY_MS), $lt: new Date(today + (toDays + 1) * DAY_MS) } } },
    { $sort: { endDate: 1 } },
    { $limit: limit },
  ]);
}

export async function renewalCounts() {
  const today = istDayStart().getTime();
  const between = (a: number, b: number) => ({
    $sum: { $cond: [{ $and: [{ $gte: ['$endDate', new Date(today + a * DAY_MS)] }, { $lt: ['$endDate', new Date(today + (b + 1) * DAY_MS)] }] }, 1, 0] },
  });
  const [r] = await Enquiry.aggregate<{ in30: number; in15: number; in7: number; expired: number }>([
    ...withEnd,
    { $group: { _id: null, in30: between(0, 30), in15: between(0, 15), in7: between(0, 7), expired: between(-30, -1) } },
    { $project: { _id: 0 } },
  ]);
  return r || { in30: 0, in15: 0, in7: 0, expired: 0 };
}
