const shanghai = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});
const dateLabel = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric',
});
const monthLabel = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'UTC', year: 'numeric', month: 'long',
});
const weekdayLabel = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'UTC', weekday: 'long',
});

export const calendarDay = (value: Date | string = new Date()) => shanghai.format(new Date(value));
const asDate = (day: string) => new Date(`${day}T12:00:00Z`);
const asDay = (date: Date) => date.toISOString().slice(0, 10);
export const calendarDateLabel = (day: string) => dateLabel.format(asDate(day));
export const calendarMonthLabel = (month: string) => monthLabel.format(asDate(`${month}-01`));
export const calendarWeekdayLabel = (day: string) => weekdayLabel.format(asDate(day));
export const mondayIndex = (day: string) => (asDate(day).getUTCDay() + 6) % 7;

export function shiftCalendarDay(day: string, count: number) {
  const date = asDate(day);
  date.setUTCDate(date.getUTCDate() + count);
  return asDay(date);
}

export function shiftCalendarMonth(day: string, count: number) {
  const date = asDate(day);
  const previousDate = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  const lastDate = new Date(date);
  lastDate.setUTCMonth(lastDate.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(previousDate, lastDate.getUTCDate()));
  return asDay(date);
}

export function calendarWeeks(month: string) {
  const firstDay = `${month}-01`;
  const firstMonday = shiftCalendarDay(firstDay, -mondayIndex(firstDay));
  return Array.from({length: 6}, (_, week) =>
    Array.from({length: 7}, (_, weekday) => shiftCalendarDay(firstMonday, week * 7 + weekday)),
  );
}

export function calendarKeyboardDay(day: string, key: string, shiftKey: boolean) {
  switch (key) {
    case 'ArrowLeft': return shiftCalendarDay(day, -1);
    case 'ArrowRight': return shiftCalendarDay(day, 1);
    case 'ArrowUp': return shiftCalendarDay(day, -7);
    case 'ArrowDown': return shiftCalendarDay(day, 7);
    case 'Home': return shiftCalendarDay(day, -mondayIndex(day));
    case 'End': return shiftCalendarDay(day, 6 - mondayIndex(day));
    case 'PageUp': return shiftCalendarMonth(day, shiftKey ? -12 : -1);
    case 'PageDown': return shiftCalendarMonth(day, shiftKey ? 12 : 1);
  }
}

export function isCalendarDay(day: string) {
  const date = asDate(day);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(date.getTime()) && asDay(date) === day;
}
