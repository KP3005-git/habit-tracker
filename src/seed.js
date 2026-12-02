import { shiftDate, todayKey } from './habits.js';
import { localTime } from './sun.js';

export function seedState(now, theme = 'auto') {
  const today = todayKey(now);
  const examples = [
    { id: 'walk', name: 'Morning walk', category: 'fitness', offsets: [-13, 0] },
    { id: 'water', name: 'Drink water', category: 'health', offsets: [-8, -1] },
    { id: 'read', name: 'Read 10 pages', category: 'learning', offsets: [-21, -1] },
    { id: 'breath', name: 'Five-min breath', category: 'mindfulness', offsets: [-3, -2] },
    { id: 'scroll', name: 'Late-night scroll', category: null, offsets: [-2, 0] },
  ];
  const habits = [];
  const logs = [];

  for (const { id, name, category, offsets: [start, end] } of examples) {
    const type = category === null ? 'weed' : 'good';
    const kind = type === 'good' ? 'done' : 'noted';
    habits.push({ id, name, type, category, createdOn: shiftDate(today, start), archivedOn: null, schedule: 'daily' });
    for (let offset = start; offset <= end; offset++) {
      if (type === 'weed' && offset === -1) continue;
      const date = shiftDate(today, offset);
      const timestamp = Math.min(localTime(Date.parse(date), 8), now.getTime());
      logs.push({ id: `seed-${id}-${date}`, habitId: id, date, kind, loggedAt: new Date(timestamp).toISOString() });
    }
  }

  return {
    schemaVersion: 1,
    settings: {
      identityLine: 'I am the type of person who shows up.',
      theme,
      location: { latitude: 41.0793, longitude: -85.1394 },
    },
    habits,
    logs,
  };
}
