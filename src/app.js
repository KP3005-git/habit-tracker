import { changeLog, dateKey, habitProgress, overallProgress, stages, todayKey } from './habits.js';
import { shiftMonth } from './month.js';
import { renderMonth } from './month-view.js';
import { seedState } from './seed.js';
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
const levelRing = document.querySelector('.level');
const storageStatus = document.querySelector('#storage-status');
const monthView = document.querySelector('#month');
let visibleMonth;
let renderedDate;
let timer;
let store;
let state;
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

function updateState(change, afterSave) {
  pending = pending.then(async () => {
    if (!store) return;
    try {
      state = await store.update(change);
      storageStatus.hidden = true;
      afterSave();
    } catch {
      storageStatus.textContent = 'Could not save the change. Please try again.';
      storageStatus.hidden = false;
    }
  });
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
  const category = habit.category[0].toUpperCase() + habit.category.slice(1);
  const icon = stage.toLowerCase().replaceAll(' ', '-');
  row.dataset.category = habit.category;
  fillRow(row, habit.name, `${category} · ${stage} · ${current}-day streak`, icon);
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
    log.habitId === habit.id && log.date === today && log.kind === 'noted').length;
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
    if (habit.createdOn > today || (habit.archivedOn !== null && habit.archivedOn <= today)) continue;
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
    if (habit.id === focusedHabit && focusedAction) {
      const control = row.querySelector(`[data-action="${focusedAction}"]:enabled`) ??
        row.querySelector('button:enabled');
      control?.focus({ preventScroll: true });
    }
  }
}

try {
  store = await openStore(() => seedState(new Date(), legacyTheme()));
  state = store.state;
  refreshSky();
} catch {
  storageStatus.textContent = 'Could not open habit storage. Reload to try again.';
  storageStatus.hidden = false;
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

const tabs = document.querySelectorAll('.navigation button');
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    for (const item of tabs) {
      document.getElementById(item.dataset.view).hidden = item !== tab;
      item.removeAttribute('aria-current');
    }
    tab.setAttribute('aria-current', 'page');
    refreshMonth();
  });
}

if ('serviceWorker' in navigator) {
  const worker = new URL('../sw.js', import.meta.url);
  await navigator.serviceWorker.register(worker).catch(() => {
    // The online shell remains available if the browser disables service workers.
  });
}
