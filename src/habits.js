import { nextTimestamp } from './record-time.js';
import { localDate } from './sun.js';

const day = 86_400_000;
const xpPerDone = 15;
const xpPerLevel = 300;
export const stages = ['Seed', 'Sprout', 'Sapling', 'Young tree', 'Strong tree'];
const stageThresholds = [0, 2, 7, 14, 21];

export const dateKey = (date) => new Date(date).toISOString().slice(0, 10);
export const todayKey = (now) => dateKey(localDate(now));
export const shiftDate = (date, days) => dateKey(Date.parse(date) + days * day);

function streaks(dates, today) {
  let run = 0;
  let best = 0;
  let previous = null;
  for (const date of [...new Set(dates)].filter((date) => date <= today).sort()) {
    run = previous === shiftDate(date, -1) ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  const current = previous === today || previous === shiftDate(today, -1) ? run : 0;
  return { current, best };
}

export function habitProgress(habit, logs, today) {
  const dates = logs.filter((log) => !log.deletedAt && log.habitId === habit.id && log.kind === 'done')
    .map((log) => log.date);
  const { current, best } = streaks(dates, today);
  const done = dates.includes(today);
  const yesterday = shiftDate(today, -1);
  const wilting = !done && habit.createdOn <= yesterday && !dates.includes(yesterday);
  const stage = wilting ? 'Wilting sprout' : stages[stageThresholds.findLastIndex((min) => current >= min)];
  return { current, best, done, stage, wilting };
}

export function overallProgress(logs, today) {
  const done = logs.filter((log) => !log.deletedAt && log.kind === 'done' && log.date <= today);
  const xp = done.length * xpPerDone;
  return {
    xp,
    level: 1 + Math.floor(xp / xpPerLevel),
    fraction: (xp % xpPerLevel) / xpPerLevel,
    streak: streaks(done.map((log) => log.date), today).current,
  };
}

export function isActiveHabit(habit, date) {
  return !habit.deletedAt && habit.createdOn <= date && (habit.archivedOn === null || date < habit.archivedOn);
}

export function changeLog(state, habitId, action, now, id) {
  const date = todayKey(now);
  const habit = state.habits.find((item) => item.id === habitId);
  if (!habit || !isActiveHabit(habit, date)) {
    return state;
  }
  const kind = habit.type === 'good' ? 'done' : 'noted';
  if (kind === 'done' ? action !== 'done' : !['note', 'undo'].includes(action)) return state;
  let index = -1;
  for (const [position, log] of state.logs.entries()) {
    if (log.deletedAt || log.habitId !== habitId || log.date !== date || log.kind !== kind) continue;
    if (index < 0 || Date.parse(log.loggedAt) >= Date.parse(state.logs[index].loggedAt)) index = position;
  }
  if (kind === 'noted' && action === 'undo' && index === -1) return state;
  const remove = kind === 'done' ? index !== -1 : action === 'undo';
  const logs = [...state.logs];
  if (remove) {
    const updatedAt = nextTimestamp(now, logs[index]);
    logs[index] = { ...logs[index], updatedAt, deletedAt: updatedAt };
  } else {
    const loggedAt = now.toISOString();
    logs.push({ id, habitId, date, kind, loggedAt, updatedAt: loggedAt });
  }
  return { ...state, logs };
}
