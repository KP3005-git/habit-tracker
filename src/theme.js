import { localDate, localTime, sunBoundaries } from './sun.js';

export const modes = ['auto', 'day', 'night'];
export const themeKey = 'habit-tracker-theme';

export function resolveTheme(now, mode = 'auto', calculate = sunBoundaries) {
  if (mode === 'day' || mode === 'night') return { theme: mode, nextChange: null };

  const date = localDate(now);
  let sunrise, sunset;
  try {
    ({ sunrise, sunset } = calculate(date));
    if (!Number.isFinite(sunrise) || !Number.isFinite(sunset) || sunrise >= sunset) {
      throw new RangeError('Invalid solar boundaries.');
    }
  } catch {
    sunrise = localTime(date, 7, 30);
    sunset = localTime(date, 17, 30);
  }

  if (now < sunrise) return { theme: 'night', nextChange: sunrise };
  if (now < sunset) return { theme: 'day', nextChange: sunset };
  // Recalculate tomorrow's sunrise when the local calendar rolls over.
  // At midnight on a DST change date the previous evening's UTC offset still applies.
  return { theme: 'night', nextChange: localTime(date, 24) };
}
