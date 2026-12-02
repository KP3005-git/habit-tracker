import { monthLegend, monthWeeks } from './month.js';

const title = document.querySelector('#month-title');
const identity = document.querySelector('#month-identity');
const grid = document.querySelector('.month-grid tbody');
const legend = document.querySelector('.garden-legend');
const monthFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'long', year: 'numeric',
});

function markIcon({ id, color }, shape = id === 'weed' ? 'stone' : 'sprout') {
  const svg = document.querySelector('#garden-mark').content.firstElementChild.cloneNode(true);
  svg.dataset.mark = id;
  svg.style.color = color;
  svg.querySelector('use').setAttribute('href', `#garden-${shape}`);
  return svg;
}

export function renderMonth(month, state, today) {
  title.textContent = monthFormat.format(new Date(`${month}-01T00:00:00Z`));
  identity.textContent = state.settings.identityLine;
  const weeks = monthWeeks(month, state, today);
  const categories = monthLegend(state, weeks);
  const byId = new Map(categories.map((category) => [category.id, category]));
  legend.replaceChildren(...categories.map((category) => {
    const item = document.createElement('li');
    item.append(markIcon(category), category.name);
    return item;
  }));
  const rows = weeks.map((week) => {
    const row = document.createElement('tr');
    for (const day of week) {
      const cell = row.insertCell();
      if (!day) continue;
      const tile = document.createElement('div');
      tile.className = 'glass garden-day';
      tile.dataset.date = day.date;
      if (day.isToday) tile.setAttribute('aria-current', 'date');

      const number = document.createElement('span');
      number.textContent = day.number;
      tile.append(number);

      if (day.marks.length) {
        const marks = document.createElement('span');
        marks.className = 'garden-marks';
        const goodCount = day.marks.filter((mark) => mark !== 'weed').length;
        for (const mark of day.marks) {
          const category = byId.get(mark);
          const singleBuiltIn = goodCount === 1 && ['health', 'learning', 'mindfulness'].includes(mark);
          marks.append(markIcon(category, singleBuiltIn ? 'seed' : undefined));
        }
        const description = document.createElement('span');
        description.className = 'garden-description';
        description.textContent = day.marks.map((mark) => byId.get(mark).name).join(', ');
        tile.append(marks, description);
      }
      cell.append(tile);
    }
    return row;
  });
  grid.replaceChildren(...rows);
}
