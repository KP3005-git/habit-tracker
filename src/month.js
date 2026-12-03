import { dateKey, shiftDate } from './habits.js';

import { categoryDetails, selectableCategories } from './categories.js';

function legendIds(state) {
  return [...selectableCategories(state).map(({ id }) => id), 'weed'];
}

export function monthLegend(state, weeks) {
  const ids = new Set(legendIds(state));
  for (const day of weeks.flat()) {
    for (const mark of day?.marks ?? []) ids.add(mark);
  }
  return [...ids].map((id) => categoryDetails(state, id));
}

export function shiftMonth(month, offset) {
  const start = new Date(`${month}-01T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() + offset);
  return dateKey(start).slice(0, 7);
}

export function monthWeeks(month, state, today) {
  const { habits, logs } = state;
  const known = legendIds(state);
  const start = `${month}-01`;
  const end = `${shiftMonth(month, 1)}-01`;
  const habitsById = new Map(habits.map((habit) => [habit.id, habit]));
  const marksByDate = new Map();
  for (const log of logs) {
    if (log.deletedAt || log.date < start || log.date >= end) continue;
    const habit = habitsById.get(log.habitId);
    if (!habit || habit.deletedAt || (habit.archivedOn && log.date > habit.archivedOn)) continue;
    const mark = log.kind === 'noted' ? 'weed' : log.category ?? habit.category ?? 'other';
    if (!marksByDate.has(log.date)) marksByDate.set(log.date, new Set());
    marksByDate.get(log.date).add(mark);
  }

  const cells = Array(new Date(start).getUTCDay()).fill(null);
  for (let date = start; date < end; date = shiftDate(date, 1)) {
    const logged = marksByDate.get(date);
    cells.push({
      date,
      number: Number(date.slice(-2)),
      isToday: date === today,
      marks: logged ? [...known.filter((mark) => logged.has(mark)),
        ...[...logged].filter((mark) => !known.includes(mark))] : [],
    });
  }
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}
