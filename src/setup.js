import { categories, isActiveHabit, todayKey } from './habits.js';

export function saveIdentity(state, line) {
  return { ...state, settings: { ...state.settings, identityLine: line.trim() } };
}

function editableHabit(state, id, today) {
  const habit = state.habits.find((item) => item.id === id);
  if (!habit || !isActiveHabit(habit, today)) throw new Error('This habit is no longer active.');
  return habit;
}

export function saveHabit(state, draft, now, id, editingId = null) {
  const name = draft.name.trim();
  if (!name) throw new Error('Enter a habit name.');
  const { type } = draft;
  if (type !== 'good' && type !== 'weed') throw new Error('Choose a habit type.');
  const category = type === 'weed' ? null : draft.category;
  if (type === 'good' && !Object.hasOwn(categories, category)) throw new Error('Choose a category.');

  const today = todayKey(now);
  if (editingId === null) {
    const habit = { id, name, type, category, schedule: 'daily', createdOn: today, archivedOn: null };
    return { ...state, habits: [...state.habits, habit] };
  }

  const habit = editableHabit(state, editingId, today);
  const habits = state.habits.map((item) => item === habit ? { ...habit, name, type, category } : item);
  // Older completions inherit their category from the habit until it changes.
  const logs = habit.type === 'good' && habit.category !== category
    ? state.logs.map((log) => log.habitId === habit.id && log.kind === 'done' && log.category == null
      ? { ...log, category: habit.category }
      : log)
    : state.logs;
  return { ...state, habits, logs };
}

export function archiveHabit(state, id, now) {
  const archivedOn = todayKey(now);
  const habit = editableHabit(state, id, archivedOn);
  const habits = state.habits.map((item) => item === habit ? { ...habit, archivedOn } : item);
  return { ...state, habits };
}
