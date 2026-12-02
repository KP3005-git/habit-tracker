export const localZone = 'America/Indiana/Indianapolis';
const latitude = 41.0793;
const longitude = -85.1394;
const minute = 60_000;
const day = 1_440 * minute;
const radians = Math.PI / 180;
const localParts = new Intl.DateTimeFormat('en-US', {
  timeZone: localZone, year: 'numeric', month: 'numeric', day: 'numeric',
});
const localOffset = new Intl.DateTimeFormat('en-US', {
  timeZone: localZone, timeZoneName: 'longOffset',
});

export function localDate(now) {
  const parts = Object.fromEntries(localParts.formatToParts(now).map(({ type, value }) => [type, value]));
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

export function localTime(date, hour, minutes = 0) {
  const noon = date + 12 * 60 * minute;
  const offset = localOffset.formatToParts(noon).find(({ type }) => type === 'timeZoneName').value;
  const [, sign, hours, remainder] = offset.match(/^GMT([+-])(\d\d):(\d\d)$/);
  const offsetMinutes = (Number(hours) * 60 + Number(remainder)) * (sign === '-' ? -1 : 1);
  return date + (hour * 60 + minutes - offsetMinutes) * minute;
}

// Approximate solar declination and equation of time using the NOAA fractional-year equations.
// The 90.833° zenith includes atmospheric refraction and the radius of the sun.
export function sunBoundaries(date) {
  if (!Number.isFinite(date)) throw new RangeError('Expected a UTC calendar date.');
  const year = new Date(date).getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const yearDays = (Date.UTC(year + 1, 0, 1) - yearStart) / day;
  const angle = 2 * Math.PI * (date - yearStart) / (yearDays * day);
  const equation = 229.18 * (0.000075 + 0.001868 * Math.cos(angle) - 0.032077 * Math.sin(angle)
    - 0.014615 * Math.cos(2 * angle) - 0.040849 * Math.sin(2 * angle));
  const declination = 0.006918 - 0.399912 * Math.cos(angle) + 0.070257 * Math.sin(angle)
    - 0.006758 * Math.cos(2 * angle) + 0.000907 * Math.sin(2 * angle)
    - 0.002697 * Math.cos(3 * angle) + 0.00148 * Math.sin(3 * angle);
  const lat = latitude * radians;
  const hourAngle = Math.acos((Math.cos(90.833 * radians) - Math.sin(lat) * Math.sin(declination))
    / (Math.cos(lat) * Math.cos(declination))) / radians;
  if (!Number.isFinite(hourAngle)) throw new RangeError('Solar boundaries unavailable.');

  const solarNoon = 720 - 4 * longitude - equation;
  return {
    sunrise: date + (solarNoon - 4 * hourAngle) * minute,
    sunset: date + (solarNoon + 4 * hourAngle) * minute,
  };
}
