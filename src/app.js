import { parseBackup, restoreBackup, serializeBackup } from './backup.js';
import { archiveCategory, CategoryError, categoryDetails, categoryPalette, saveCategory, selectableCategories } from './categories.js';
import { changeLog, dateKey, habitProgress, isActiveHabit, overallProgress, stages, todayKey } from './habits.js';
import { shiftMonth } from './month.js';
import { renderMonth } from './month-view.js';
import { mountQuoteCard } from './quote-card.js';
import { createEmptyState, defaultIdentity } from './state.js';
import { archiveHabit, saveHabit, saveIdentity } from './setup.js';
import { createSync, syncSettingsKey } from './sync.js';
import { mountSync } from './sync-view.js';
import { openStore } from './storage.js';
import { localDate, localTime, localZone } from './sun.js';
import { modes, resolveTheme, themeKey } from './theme.js';

const root = document.documentElement;
const modeButton = document.querySelector('.theme-button');
const dateElement = document.querySelector('.today-date');
const themeMeta = document.querySelector('meta[name="theme-color"]');
const statusBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
const dateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: localZone, weekday: 'short', month: 'short', day: 'numeric',
});
const rowTemplate = document.querySelector('#row-content');
const checkTemplate = document.querySelector('#check-control');
const list = document.querySelector('#habit-list');
const weeds = document.querySelector('#weed-list');
const emptyHabits = document.querySelector('#empty-habits');
const emptyWeeds = document.querySelector('#empty-weeds');
const levelRing = document.querySelector('.level');
const storageStatus = document.querySelector('#storage-status');
const updateQuoteVisibility = mountQuoteCard(document.querySelector('.quote-card'), document.querySelector('#today'));
const monthView = document.querySelector('#month');
let visibleMonth;
let renderedDate;
let timer;
let store;
let state;
let sync;
let pending = Promise.resolve();

function legacyTheme() {
  try {
    const mode = localStorage.getItem(themeKey);
    if (modes.includes(mode)) return mode;
  } catch {
    // The legacy theme preference is optional.
  }
  return 'auto';
}

function refreshSky() {
  clearTimeout(timer);
  const now = new Date();
  const mode = state?.settings.theme ?? legacyTheme();
  const { theme, nextChange } = resolveTheme(now, mode);
  root.dataset.theme = theme;
  root.dataset.themeMode = mode;
  themeMeta.content = theme === 'day' ? '#CDE9F8' : '#1A2340';
  statusBar.content = theme === 'day' ? 'default' : 'black';
  const nextMode = modes[(modes.indexOf(mode) + 1) % modes.length];
  const label = `Theme: ${mode[0].toUpperCase() + mode.slice(1)}. Switch to ${nextMode}.`;
  modeButton.setAttribute('aria-label', label);
  modeButton.title = label;

  const today = localDate(now);
  const previousDate = dateElement.dateTime;
  dateElement.textContent = dateFormat.format(now);
  dateElement.dateTime = dateKey(today);
  if (!visibleMonth || visibleMonth === previousDate.slice(0, 7)) {
    visibleMonth = dateElement.dateTime.slice(0, 7);
  }
  if (state && renderedDate !== dateElement.dateTime) renderToday(dateElement.dateTime);
  if (previousDate !== dateElement.dateTime) refreshMonth();
  const midnight = localTime(today, 24);
  timer = setTimeout(refreshSky, Math.ceil(Math.min(nextChange ?? midnight, midnight) - now));
}

function updateState(change, afterSave, onError) {
  pending = pending.then(async () => {
    if (!store) return;
    try {
      let changed = false;
      state = await store.update((current) => {
        const next = change(current);
        changed = next.habits !== current.habits || next.logs !== current.logs ||
          next.customCategories !== current.customCategories || next.identity !== current.identity;
        return next;
      });
      if (changed) sync?.changed();
      storageStatus.hidden = true;
      afterSave();
    } catch (error) {
      if (onError?.(error)) return;
      storageStatus.textContent = 'Could not save the change. Please try again.';
      storageStatus.hidden = false;
    }
  });
  return pending;
}

modeButton.addEventListener('click', () => {
  updateState((current) => {
    const nextMode = modes[(modes.indexOf(current.settings.theme) + 1) % modes.length];
    return { ...current, settings: { ...current.settings, theme: nextMode } };
  }, refreshSky);
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshSky();
});
refreshSky();

function fillRow(row, name, description, icon) {
  const content = rowTemplate.content.cloneNode(true);
  content.querySelector('use').setAttribute('href', `./assets/growth.svg#${icon}`);
  content.querySelector('h3').textContent = name;
  content.querySelector('p').textContent = description;
  row.append(content);
}

function updateLog(habit, action) {
  const now = new Date();
  const id = globalThis.crypto.randomUUID();
  updateState(
    (current) => changeLog(current, habit.id, action, now, id),
    () => {
      const today = todayKey(new Date());
      const burst = state.logs.some((log) => log.id === id && log.kind === 'done' && log.date === today);
      renderToday(today, burst ? habit.id : null);
      refreshMonth();
    },
  );
}

function goodRow(row, habit, today, burst) {
  const { current, done, stage, wilting } = habitProgress(habit, state.logs, today);
  const category = categoryDetails(state, habit.category);
  const icon = stage.toLowerCase().replaceAll(' ', '-');
  row.dataset.category = habit.category;
  row.style.setProperty('--tree', category.color);
  fillRow(row, habit.name, `${category.name} · ${stage} · ${current}-day streak`, icon);
  if (wilting) {
    const nudge = document.createElement('p');
    nudge.textContent = 'Today is a fresh start.';
    row.querySelector('.habit-copy').append(nudge);
  }

  const check = checkTemplate.content.firstElementChild.cloneNode(true);
  check.dataset.action = 'done';
  check.setAttribute('aria-label', `Complete ${habit.name}`);
  check.setAttribute('aria-pressed', String(done));
  check.addEventListener('click', () => updateLog(habit, 'done'));
  if (burst) {
    check.classList.add('show-xp');
    setTimeout(() => check.classList.remove('show-xp'), 1500);
  }
  row.append(check);
}

function weedRow(row, habit, today) {
  const count = state.logs.filter((log) =>
    !log.deletedAt && log.habitId === habit.id && log.date === today && log.kind === 'noted').length;
  row.classList.add('weed-row');
  fillRow(row, habit.name, `Noted · ${count} ${count === 1 ? 'time' : 'times'}`, 'weed');
  const controls = document.createElement('div');
  controls.className = 'weed-controls';
  for (const [action, symbol, label] of [
    ['undo', '−', `Undo last ${habit.name} note`],
    ['note', '+', `Note ${habit.name}`],
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.action = action;
    button.textContent = symbol;
    button.setAttribute('aria-label', label);
    button.disabled = action === 'undo' && count === 0;
    button.addEventListener('click', () => updateLog(habit, action));
    controls.append(button);
  }
  row.append(controls);
}

function renderToday(today, burstHabit = null) {
  renderedDate = today;
  const { xp, level, fraction, streak } = overallProgress(state.logs, today);
  document.querySelector('#identity-line').textContent = state.settings.identityLine;
  levelRing.querySelector('strong').textContent = `Level ${level}`;
  levelRing.querySelector('small').textContent = stages[Math.min(level, stages.length) - 1];
  levelRing.style.setProperty('--level-progress', `${fraction * 100}%`);
  document.querySelector('.total-xp strong').textContent = `${xp.toLocaleString('en-US')} XP`;
  const streakText = document.querySelector('.streak strong');
  streakText.replaceChildren(`${streak}-day`, document.createElement('br'), 'streak');

  const focused = document.activeElement;
  const focusedHabit = focused.closest('[data-habit]')?.dataset.habit;
  const focusedAction = focused.dataset.action;
  list.replaceChildren();
  weeds.replaceChildren();
  for (const habit of state.habits) {
    if (!isActiveHabit(habit, today)) continue;
    const good = habit.type === 'good';
    const row = document.createElement(good ? 'li' : 'div');
    row.className = 'glass habit-row';
    row.dataset.habit = habit.id;
    if (good) {
      goodRow(row, habit, today, habit.id === burstHabit);
      list.append(row);
    } else {
      weedRow(row, habit, today);
      weeds.append(row);
    }
    const heading = row.querySelector('h3');
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'habit-edit';
    edit.dataset.action = 'edit';
    edit.textContent = habit.name;
    edit.setAttribute('aria-label', `Edit ${habit.name}`);
    edit.title = 'Edit habit';
    edit.addEventListener('click', () => openSetup(habit));
    heading.replaceChildren(edit);
    if (habit.id === focusedHabit && focusedAction) {
      const control = row.querySelector(`[data-action="${focusedAction}"]:enabled`) ??
        row.querySelector('button:enabled');
      control?.focus({ preventScroll: true });
    }
  }
  list.hidden = !list.childElementCount;
  emptyHabits.hidden = !list.hidden;
  emptyWeeds.hidden = Boolean(weeds.childElementCount);
}

function refreshMonth() {
  if (state && !monthView.hidden) renderMonth(visibleMonth, state, dateElement.dateTime);
}

for (const button of monthView.querySelectorAll('[data-month-step]')) {
  button.addEventListener('click', () => {
    if (!visibleMonth) return;
    visibleMonth = shiftMonth(visibleMonth, Number(button.dataset.monthStep));
    refreshMonth();
  });
}

const navigation = document.querySelector('.navigation');
const tabs = navigation.querySelectorAll('button');
const welcome = document.querySelector('#welcome');
const welcomeForm = document.querySelector('#welcome-form');
const setupTitle = document.querySelector('#setup-title');
const form = document.querySelector('#habit-form');
const identity = form.elements.identity;
const habitName = form.elements.habitName;
const categoryPanel = form.querySelector('#setup-categories');
const categoryFieldset = categoryPanel.querySelector('fieldset');
const categoryOptions = form.querySelector('#category-options');
const preview = form.querySelector('#setup-preview');
const saveButton = form.querySelector('.setup-save');
const archiveButton = form.querySelector('.setup-archive');
const identityButton = form.querySelector('#save-identity');
const identityStatus = form.querySelector('#identity-status');
let editingHabit = null;
let setupVisit = 0;

const retainedCategory = form.querySelector('#retained-category');
const editCategory = form.querySelector('#edit-category');
const categoryDialog = document.querySelector('#category-dialog');
const categoryForm = document.querySelector('#category-form');
const categoryName = categoryForm.elements.categoryName;
const categoryTitle = categoryForm.querySelector('#category-title');
const categoryStatus = categoryForm.querySelector('#category-status');
const archiveCategoryButton = categoryForm.querySelector('#archive-category');
const saveCategoryButton = categoryForm.querySelector('[type="submit"]');
const cancelCategoryButton = categoryForm.querySelector('#cancel-category');
let editingCategoryId = null;

function pebble({ name, color }, group, value) {
  const label = document.createElement('label');
  label.className = 'setup-option';
  label.style.setProperty('--tree', color);
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = group;
  radio.value = value;
  radio.required = true;
  const text = document.createElement('span');
  text.textContent = name;
  label.append(radio, text);
  return label;
}

const newCategory = document.createElement('button');
newCategory.type = 'button';
newCategory.className = 'setup-option new-category';
newCategory.textContent = 'New category';
newCategory.addEventListener('click', () => openCategory());
editCategory.addEventListener('click', () => openCategory(form.elements.category.value));

categoryForm.querySelector('#category-colors').replaceChildren(...categoryPalette.map((color) =>
  pebble(color, 'color', color.color)));

function renderCategories(selected) {
  const available = selectableCategories(state);
  const keepsUnavailable = editingHabit?.type === 'good' &&
    !available.some(({ id }) => id === editingHabit.category);
  const options = available.map((category) => {
    const label = pebble(category, 'category', category.id);
    label.dataset.category = category.id;
    label.classList.toggle('custom-pebble', Object.hasOwn(category, 'archivedOn'));
    label.firstElementChild.required = !keepsUnavailable;
    return label;
  });
  categoryOptions.replaceChildren(...options, newCategory);
  form.elements.category.value = selected;
}

function openCategory(id = null) {
  editingCategoryId = id;
  const category = id ? categoryDetails(state, id) : null;
  categoryTitle.textContent = id ? 'Edit category' : 'New category';
  categoryName.value = category?.name ?? '';
  categoryForm.elements.color.value = category?.color ?? categoryPalette[0].color;
  archiveCategoryButton.hidden = !id;
  categoryStatus.hidden = true;
  categoryDialog.showModal();
}

cancelCategoryButton.addEventListener('click', () => categoryDialog.close());
categoryDialog.addEventListener('cancel', (event) => {
  if (saveCategoryButton.disabled) event.preventDefault();
});

async function commitCategory(change, selected) {
  if (saveCategoryButton.disabled) return;
  saveCategoryButton.disabled = true;
  archiveCategoryButton.disabled = true;
  cancelCategoryButton.disabled = true;
  categoryStatus.hidden = true;
  await updateState(change, () => {
    categoryDialog.close();
    renderCategories(selected);
    refreshPreview();
    const selectedPebble = [...categoryOptions.querySelectorAll('input')]
      .find((radio) => radio.value === selected);
    (selectedPebble ?? newCategory).focus({ preventScroll: true });
    renderToday(dateElement.dateTime);
    refreshMonth();
  }, (error) => {
    categoryStatus.textContent = error instanceof CategoryError
      ? error.message : 'Could not save the category. Please try again.';
    categoryStatus.hidden = false;
    return true;
  });
  saveCategoryButton.disabled = false;
  archiveCategoryButton.disabled = false;
  cancelCategoryButton.disabled = false;
}

categoryForm.addEventListener('input', () => { categoryStatus.hidden = true; });
categoryForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const id = editingCategoryId ?? crypto.randomUUID();
  const editing = editingCategoryId !== null;
  const draft = { name: categoryName.value, color: categoryForm.elements.color.value };
  commitCategory((current) => saveCategory(current, draft, id, editing), id);
});

archiveCategoryButton.addEventListener('click', () => {
  const id = editingCategoryId;
  commitCategory((current) => archiveCategory(current, id, new Date()), '');
});

function showView(view) {
  welcome.hidden = true;
  navigation.hidden = false;
  for (const tab of tabs) {
    const active = tab.dataset.view === view;
    document.getElementById(tab.dataset.view).hidden = !active;
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  updateQuoteVisibility();
  if (view !== 'new') setupVisit++;
  refreshMonth();
}

function refreshPreview() {
  const weed = form.elements.type.value === 'weed';
  const selected = form.elements.category.value;
  const category = weed ? '' : selected || editingHabit?.category || '';
  const details = category ? categoryDetails(state, category) : null;
  const custom = state.customCategories?.some((entry) => entry.id === selected && entry.archivedOn === null);
  editCategory.hidden = !custom;
  retainedCategory.hidden = !details || Boolean(selected);
  retainedCategory.textContent = details ? `Current category: ${details.name}` : '';
  categoryPanel.hidden = weed;
  categoryFieldset.disabled = weed;

  preview.replaceChildren();
  preview.dataset.category = category;
  preview.style.setProperty('--tree', details?.color ?? '');
  preview.classList.toggle('weed-row', weed);
  const stage = editingHabit && state
    ? habitProgress(editingHabit, state.logs, dateElement.dateTime).stage
    : 'Seed';
  fillRow(preview, habitName.value.trim() || 'Habit name',
    weed ? 'Weed · Logged, not judged' : details?.name ?? 'Choose a category',
    weed ? 'weed' : stage.toLowerCase().replaceAll(' ', '-'));
  if (!weed) {
    const xp = document.createElement('span');
    xp.className = 'preview-xp';
    xp.textContent = '+15 XP';
    preview.append(xp);
  }
}

function openSetup(habit = null) {
  if (!state) return;
  setupVisit++;
  editingHabit = habit;
  form.reset();
  habitName.setCustomValidity('');
  identity.value = state.settings.identityLine;
  identityStatus.hidden = true;
  habitName.value = habit?.name ?? '';
  form.elements.type.value = habit?.type ?? 'good';
  renderCategories(habit?.category ?? '');
  setupTitle.textContent = habit ? 'Edit habit' : 'New habit';
  archiveButton.hidden = !habit;
  refreshPreview();
  showView('new');
  if (habit) setupTitle.focus();
}

form.addEventListener('input', (event) => {
  if (event.target === identity) {
    identityStatus.hidden = true;
    return;
  }
  habitName.setCustomValidity('');
  refreshPreview();
});

async function commitSetup(change, stay = false) {
  const visit = setupVisit;
  const buttons = [saveButton, archiveButton, identityButton];
  for (const button of buttons) button.disabled = true;
  await updateState(change, () => {
    renderToday(dateElement.dateTime);
    refreshMonth();
    if (visit !== setupVisit) return;
    if (stay) {
      identityStatus.textContent = 'Identity saved.';
      identityStatus.hidden = identity.value.trim() !== state.settings.identityLine;
    } else {
      showView('today');
      document.querySelector('[data-view="today"]').focus();
    }
  });
  for (const button of buttons) button.disabled = false;
}

identityButton.addEventListener('click', () => {
  const line = identity.value;
  commitSetup((current) => saveIdentity(current, line), true);
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (saveButton.disabled) return;
  const name = habitName.value;
  if (!name.trim()) {
    habitName.setCustomValidity('Enter a habit name.');
    habitName.reportValidity();
    return;
  }
  const draft = {
    name, type: form.elements.type.value,
    category: form.elements.category.value || editingHabit?.category || null,
  };
  const line = identity.value;
  const editingId = editingHabit?.id ?? null;
  const identityEdited = line.trim() !== state.settings.identityLine;
  const id = editingId ?? crypto.randomUUID();
  commitSetup((current) => {
    const next = saveHabit(current, draft, new Date(), id, editingId);
    return identityEdited ? saveIdentity(next, line) : next;
  });
});

archiveButton.addEventListener('click', () => {
  const id = editingHabit.id;
  commitSetup((current) => archiveHabit(current, id, new Date()));
});

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    if (tab.dataset.view === 'new') openSetup();
    else showView(tab.dataset.view);
  });
}

document.querySelector('#add-habit').addEventListener('click', () => {
  openSetup();
  setupTitle.focus();
});

welcomeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const line = welcomeForm.elements.identity.value.trim() || defaultIdentity;
  const add = event.submitter?.value === 'add';
  const buttons = welcomeForm.querySelectorAll('button');
  for (const button of buttons) button.disabled = true;
  await updateState((current) => {
    if (!current.settings.firstRunPending) return current;
    const next = line === current.settings.identityLine ? current : saveIdentity(current, line);
    return { ...next, settings: { ...next.settings, firstRunPending: false } };
  }, () => {
    renderToday(dateElement.dateTime);
    if (add) {
      openSetup();
      setupTitle.focus();
    } else {
      showView('today');
      tabs[0].focus();
    }
  });
  for (const button of buttons) button.disabled = false;
});

const exportBackup = document.querySelector('#export-backup');
const importBackup = document.querySelector('#import-backup');
const backupFile = document.querySelector('#backup-file');
const backupStatus = document.querySelector('#backup-status');

exportBackup.addEventListener('click', () => {
  updateState((current) => current, () => {
    const blob = new Blob([serializeBackup(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const download = document.createElement('a');
    download.href = url;
    download.download = `habit-tracker-${dateElement.dateTime}.json`;
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    backupStatus.textContent = 'Backup downloaded.';
  });
});

importBackup.addEventListener('click', () => backupFile.click());
backupFile.addEventListener('change', async () => {
  const file = backupFile.files[0];
  backupFile.value = '';
  if (!file) return;
  importBackup.disabled = true;
  backupStatus.textContent = '';
  try {
    let backup;
    try {
      backup = parseBackup(await file.text());
    } catch {
      backupStatus.textContent = 'Choose a valid Habit Tracker version 1 JSON backup.';
      return;
    }
    if (!window.confirm('Restore this backup? If sync is connected, these habit changes will sync to your other devices.')) {
      backupStatus.textContent = 'Import canceled.';
      return;
    }
    await updateState((current) => restoreBackup(current, backup, new Date()), () => {
      refreshSky();
      renderToday(dateElement.dateTime);
      refreshMonth();
      if (!document.querySelector('#new').hidden) openSetup();
      backupStatus.textContent = 'Backup restored.';
    }, () => {
      backupStatus.textContent = 'Could not restore the backup. Please try again.';
      return true;
    });
  } finally {
    importBackup.disabled = false;
  }
});

try {
  store = await openStore(() => createEmptyState(legacyTheme()));
  state = store.state;
  refreshSky();
  if (state.settings.firstRunPending) {
    welcomeForm.elements.identity.value = state.settings.identityLine;
    welcome.hidden = false;
  } else {
    showView('today');
  }
  sync = createSync({
    read: () => pending.then(() => store.update((current) => current)),
    merge: (change) => {
      const task = pending.then(async () => {
        const previousIdentity = state.settings.identityLine;
        let changed = false;
        state = await store.update((current) => {
          const next = change(current);
          changed = next !== current;
          return next;
        });
        if (changed) {
          if (identity.value === previousIdentity) identity.value = state.settings.identityLine;
          if (welcomeForm.elements.identity.value === previousIdentity)
            welcomeForm.elements.identity.value = state.settings.identityLine;
          if (!document.querySelector('#new').hidden) {
            renderCategories(form.elements.category.value);
            refreshPreview();
          }
          renderToday(dateElement.dateTime);
          refreshMonth();
        }
        return state;
      });
      pending = task.catch(() => {});
      return task;
    },
  });
  mountSync(sync);
  window.addEventListener('online', () => sync.syncNow());
  window.addEventListener('storage', (event) => {
    if (event.key === syncSettingsKey || event.key === null) sync.storageChanged();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync.syncNow();
  });
  sync.syncNow();
} catch {
  storageStatus.textContent = 'Could not open habit storage. Reload to try again.';
  storageStatus.hidden = false;
}

if ('serviceWorker' in navigator) {
  const worker = new URL('../sw.js', import.meta.url);
  await navigator.serviceWorker.register(worker).catch(() => {
    // The online shell remains available if the browser disables service workers.
  });
}
