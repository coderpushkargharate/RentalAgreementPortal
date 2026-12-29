import { Types } from 'mongoose';
import { Attendance } from '@/models/misc';
import { DAY_MS, istDay, istDayStart } from './dates';

// Working hours come from the executive's Online switch: online starts a session,
// offline ends it. A session never runs past midnight (India time) of its day.

const minutesBetween = (day: string, since: Date, now: Date) => {
  const end = Math.min(now.getTime(), istDayStart(new Date(`${day}T12:00:00+05:30`)).getTime() + DAY_MS);
  return Math.max(0, Math.round((end - since.getTime()) / 60_000));
};

async function closeOpen(agentId: Types.ObjectId, now: Date, keepDay?: string) {
  const open = await Attendance.find({ agentId, openSince: { $ne: null }, ...(keepDay ? { day: { $ne: keepDay } } : {}) }).lean();
  for (const a of open) {
    const minutes = minutesBetween(a.day, a.openSince!, now);
    // Conditional on the same openSince, so two requests never count a session twice.
    await Attendance.updateOne({ _id: a._id, openSince: a.openSince }, { $set: { openSince: null, lastOutAt: new Date(a.openSince!.getTime() + minutes * 60_000) }, $inc: { minutes } });
  }
}

export async function setOnline(agentProfileId: string, online: boolean, now = new Date()) {
  const agentId = new Types.ObjectId(agentProfileId);
  const day = istDay(now);
  if (!online) return closeOpen(agentId, now);
  await closeOpen(agentId, now, day);
  await Attendance.updateOne({ agentId, day }, { $setOnInsert: { firstInAt: now, openSince: now, status: 'present' } }, { upsert: true }).catch((e: { code?: number }) => {
    if (e.code !== 11000) throw e;
  });
  // Coming back online later the same day, or working on a day marked as leave.
  await Attendance.updateOne({ agentId, day, openSince: null }, { $set: { openSince: now, status: 'present' } });
  await Attendance.updateOne({ agentId, day, firstInAt: null }, { $set: { firstInAt: now } });
}

export async function attendanceMonth(agentProfileId: string, month: string, now = new Date()) {
  const rows = await Attendance.find({ agentId: new Types.ObjectId(agentProfileId), day: { $gte: `${month}-01`, $lte: `${month}-31` } }).sort({ day: 1 }).lean();
  const days = rows.map((r) => ({
    day: r.day,
    status: r.status,
    firstInAt: r.firstInAt,
    lastOutAt: r.openSince ? null : r.lastOutAt,
    online: Boolean(r.openSince) && r.day === istDay(now),
    minutes: (r.minutes || 0) + (r.openSince ? minutesBetween(r.day, r.openSince, now) : 0),
    note: r.note,
  }));
  const present = days.filter((d) => d.status === 'present');
  return { month, days, workingDays: present.length, leaveDays: days.length - present.length, minutes: present.reduce((s, d) => s + d.minutes, 0) };
}

export async function markLeave(agentProfileId: string, day: string, leave: boolean, note?: string) {
  const key = { agentId: new Types.ObjectId(agentProfileId), day };
  if (leave) {
    // A day that was actually worked stays "present".
    if (await Attendance.exists({ ...key, firstInAt: { $ne: null } })) return false;
    await Attendance.updateOne(key, { $set: { status: 'leave', note } }, { upsert: true });
  } else await Attendance.deleteOne({ ...key, status: 'leave' });
  return true;
}
