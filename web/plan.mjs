import { problems } from './parse.mjs';

const dayMs = 86400000;
export const planKey = (bankId = '') => 'plan:' + bankId;
export const planLink = (bankId = '', date = '') => '#plan' + (bankId || date ? '/' + encodeURIComponent(bankId) : '') + (date ? '/' + date : '');

export function localDay(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}

// Use calendar dates for the allocation. A local day can contain 23 or 25 hours.
function dayNumber(value) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value) || value.startsWith('0000')) return NaN;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date.getTime() / dayMs : NaN;
}

export function addDays(day, offset) {
  const time = (dayNumber(day) + offset) * dayMs;
  if (!Number.isInteger(offset) || !Number.isFinite(time) || time > Date.UTC(9999, 11, 31) || time < Date.parse('0001-01-01')) return '';
  return new Date(time).toISOString().slice(0, 10);
}

export function dayCount(start, end) {
  const count = dayNumber(end) - dayNumber(start) + 1;
  return count > 0 ? count : 0;
}

export function quota(total, days) {
  if (!days || !total) return '';
  const min = Math.floor(total / days);
  const extra = total % days;
  if (!extra) return '每天 ' + min + ' 题';
  if (!min) return '前 ' + extra + ' 天每天 1 题，其余天可复习';
  return '前 ' + extra + ' 天每天 ' + (min + 1) + ' 题，后 ' + (days - extra) + ' 天每天 ' + min + ' 题';
}

export function assignment(plan, index) {
  const days = dayCount(plan.start, plan.end);
  if (!Number.isInteger(index) || index < 0 || index >= days) return [];
  const size = Math.floor(plan.ids.length / days);
  const extra = plan.ids.length % days;
  const first = index * size + Math.min(index, extra);
  return plan.ids.slice(first, first + size + Number(index < extra));
}

export function selectedDay(plan, date) {
  const index = dayNumber(date) - dayNumber(plan.start);
  return Math.min(dayCount(plan.start, plan.end) - 1, Math.max(0, Number.isFinite(index) ? index : 0));
}

export function readyIds(state, bankId) {
  const ids = [];
  for (const [id, { bank, question }] of state.byQuestion) {
    if ((!bankId || bank.id === bankId) && !problems(question).length) ids.push(id);
  }
  return ids;
}

export function dailyWork(plan, index, state) {
  const ids = assignment(plan, index).filter((id) => {
    const entry = state.byQuestion.get(id);
    return entry && (!plan.bankId || entry.bank.id === plan.bankId) && !problems(entry.question).length;
  });
  const pending = ids.filter((id) => !(state.marks.get(id)?.lastAt >= plan.createdAt));
  return { ids, pending, done: ids.length - pending.length };
}
