import { habits, settings, weed } from './demo.js';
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
let mode = 'auto';
let timer;

try {
  const saved = localStorage.getItem(themeKey);
  if (modes.includes(saved)) mode = saved;
} catch {
  // The control still works for this session when browser storage is blocked.
}

function refreshSky() {
  clearTimeout(timer);
  const now = new Date();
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
  dateElement.textContent = dateFormat.format(now);
  dateElement.dateTime = new Date(today).toISOString().slice(0, 10);
  const midnight = localTime(today, 24);
  timer = setTimeout(refreshSky, Math.ceil(Math.min(nextChange ?? midnight, midnight) - now));
}

modeButton.addEventListener('click', () => {
  mode = modes[(modes.indexOf(mode) + 1) % modes.length];
  try {
    localStorage.setItem(themeKey, mode);
  } catch {
    // A storage failure doesn't prevent switching the theme.
  }
  refreshSky();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshSky();
});
refreshSky();

document.querySelector('#identity-line').textContent = settings.identityLine;
const rowTemplate = document.querySelector('#row-content');
const checkTemplate = document.querySelector('#check-control');
const list = document.querySelector('#habit-list');

function fillRow(row, name, description, icon) {
  const content = rowTemplate.content.cloneNode(true);
  content.querySelector('use').setAttribute('href', `./assets/growth.svg#${icon}`);
  content.querySelector('h3').textContent = name;
  content.querySelector('p').textContent = description;
  row.append(content);
}

for (const habit of habits) {
  const row = document.createElement('li');
  row.className = 'glass habit-row';
  row.dataset.category = habit.category.toLowerCase();
  fillRow(row, habit.name, `${habit.category} · ${habit.stage} · ${habit.streak}-day streak`, habit.icon);
  const check = checkTemplate.content.firstElementChild.cloneNode(true);
  check.setAttribute('aria-label', `Complete ${habit.name}`);
  check.setAttribute('aria-pressed', String(habit.done));
  check.addEventListener('click', () => {
    check.setAttribute('aria-pressed', String(check.getAttribute('aria-pressed') !== 'true'));
  });
  row.append(check);
  list.append(row);
}
fillRow(document.querySelector('#weed'), weed.name, `Noted · ${weed.notes} time`, 'weed');

const tabs = document.querySelectorAll('.navigation button');
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    for (const item of tabs) {
      document.getElementById(item.dataset.view).hidden = item !== tab;
      item.removeAttribute('aria-current');
    }
    tab.setAttribute('aria-current', 'page');
  });
}

if ('serviceWorker' in navigator) {
  const worker = new URL('../sw.js', import.meta.url);
  await navigator.serviceWorker.register(worker).catch(() => {
    // The online shell remains available if the browser disables service workers.
  });
}
