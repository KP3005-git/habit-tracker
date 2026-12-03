import { nextTimestamp } from './record-time.js';
import { todayKey } from './habits.js';

const builtIns = [
  { id: 'health', name: 'Health', color: '#2B8F9A' },
  { id: 'learning', name: 'Learning', color: '#7B5EA7' },
  { id: 'mindfulness', name: 'Mindfulness', color: '#C9848A' },
];

const weeds = { id: 'weed', name: 'Weeds', color: '#A89880' };
// Keep the original coral only for habits and marks from older documents.
const legacyFitness = { id: 'fitness', name: 'Fitness', color: '#E85D4C' };

export const categoryPalette = [
  { name: 'Forest', color: '#367845' },
  { name: 'Blue', color: '#315FA8' },
  { name: 'Ochre', color: '#936316' },
  { name: 'Berry', color: '#923D71' },
];

export function selectableCategories(state) {
  return [...builtIns, ...(state.customCategories ?? []).filter((category) => !category.deletedAt && category.archivedOn === null)];
}

export function categoryDetails(state, id) {
  if (id === 'weed') return weeds;
  if (id === 'fitness') return legacyFitness;
  return builtIns.find((category) => category.id === id) ??
    state.customCategories?.find((category) => category.id === id && !category.deletedAt) ??
    { id, name: 'Other', color: '#796D62' };
}

export class CategoryError extends Error {}

export function saveCategory(state, draft, id, editing = false, now = new Date()) {
  const name = draft.name.trim().replace(/\s+/g, ' ');
  if (['fitness', 'gym'].includes(name.toLowerCase())) throw new CategoryError('Fitness lives in King Maker.');
  if (!name) throw new CategoryError('Enter a category name.');
  if (!categoryPalette.some(({ color }) => color === draft.color)) throw new CategoryError('Choose a color.');

  const customCategories = state.customCategories ?? [];
  if (selectableCategories(state).some((category) =>
    category.id !== id && category.name.toLowerCase() === name.toLowerCase()) ||
    name.toLowerCase() === weeds.name.toLowerCase()) {
    throw new CategoryError('That category name is already in use.');
  }
  const previous = editing ? activeCustomCategory(state, id) : undefined;
  const category = { id, name, color: draft.color, archivedOn: null, updatedAt: nextTimestamp(now, previous) };
  if (!editing) return { ...state, customCategories: [...customCategories, category] };

  return {
    ...state,
    customCategories: customCategories.map((entry) => entry.id === id ? category : entry),
  };
}

function activeCustomCategory(state, id) {
  const category = state.customCategories?.find((entry) => entry.id === id && !entry.deletedAt && entry.archivedOn === null);
  if (!category) throw new CategoryError('This category is no longer available to edit.');
  return category;
}

export function archiveCategory(state, id, now) {
  const category = activeCustomCategory(state, id);
  return {
    ...state,
    customCategories: state.customCategories.map((entry) =>
      entry === category ? { ...category, archivedOn: todayKey(now), updatedAt: nextTimestamp(now, category) } : entry),
  };
}
