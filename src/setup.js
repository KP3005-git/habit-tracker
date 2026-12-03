import { isActiveHabit, todayKey } from './habits.js';
import { selectableCategories } from './categories.js';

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
  const today = todayKey(now);
  const habit = editingId === null ? null : editableHabit(state, editingId, today);
  const keepsCategory = habit?.type === 'good' && habit.category === category;
  if (type === 'good' && !keepsCategory && !selectableCategories(state).some(({ id }) => id === category)) {
    throw new Error('Choose a category.');
  }
  if (editingId === null) {
    const created = { id, name, type, category, schedule: 'daily', createdOn: today, archivedOn: null };
    return { ...state, habits: [...state.habits, created] };
  }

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
