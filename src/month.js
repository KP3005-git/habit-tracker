import { dateKey, shiftDate } from './habits.js';

export const gardenMarks = {
  fitness: 'Fitness',
  health: 'Health',
  learning: 'Learning',
  mindfulness: 'Mindfulness',
  weed: 'Weeds',
};

export function shiftMonth(month, offset) {
  const start = new Date(`${month}-01T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() + offset);
  return dateKey(start).slice(0, 7);
}

export function monthWeeks(month, { habits, logs }, today) {
  const start = `${month}-01`;
  const end = `${shiftMonth(month, 1)}-01`;
  const categories = new Map(habits.map(({ id, type, category }) => [
    id, type === 'weed' ? { kind: 'noted', mark: 'weed' } : { kind: 'done', mark: category },
  ]));
  const marksByDate = new Map();
  for (const log of logs) {
    if (log.date < start || log.date >= end) continue;
    const category = categories.get(log.habitId);
    if (category?.kind !== log.kind) continue;
    if (!marksByDate.has(log.date)) marksByDate.set(log.date, new Set());
    marksByDate.get(log.date).add(category.mark);
  }

  const cells = Array(new Date(start).getUTCDay()).fill(null);
  for (let date = start; date < end; date = shiftDate(date, 1)) {
    const logged = marksByDate.get(date);
    cells.push({
      date,
      number: Number(date.slice(-2)),
      isToday: date === today,
      marks: Object.keys(gardenMarks).filter((mark) => logged?.has(mark)),
    });
  }
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}
