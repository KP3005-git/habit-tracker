import { gardenMarks, monthWeeks } from './month.js';

const title = document.querySelector('#month-title');
const identity = document.querySelector('#month-identity');
const grid = document.querySelector('.month-grid tbody');
const legend = document.querySelector('.garden-legend');
const monthFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'long', year: 'numeric',
});

function markIcon(mark, shape = mark === 'weed' ? 'stone' : 'sprout') {
  const svg = document.querySelector('#garden-mark').content.firstElementChild.cloneNode(true);
  svg.dataset.mark = mark;
  svg.querySelector('use').setAttribute('href', `#garden-${shape}`);
  return svg;
}

for (const [mark, label] of Object.entries(gardenMarks)) {
  const item = document.createElement('li');
  item.append(markIcon(mark), label);
  legend.append(item);
}

export function renderMonth(month, state, today) {
  title.textContent = monthFormat.format(new Date(`${month}-01T00:00:00Z`));
  identity.textContent = state.settings.identityLine;
  const rows = monthWeeks(month, state, today).map((week) => {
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
          marks.append(mark === 'weed' ? markIcon(mark) :
            markIcon(mark, goodCount === 1 ? 'seed' : 'sprout'));
        }
        const description = document.createElement('span');
        description.className = 'garden-description';
        description.textContent = day.marks.map((mark) => gardenMarks[mark]).join(', ');
        tile.append(marks, description);
      }
      cell.append(tile);
    }
    return row;
  });
  grid.replaceChildren(...rows);
}
