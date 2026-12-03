export const epoch = '1970-01-01T00:00:00.000Z';
export const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
export const isTimestamp = (value) => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
  isDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().length === 24;

export const canonicalTimestamp = (value) => new Date(value).toISOString();
export const recordTime = (record) => record.updatedAt ? canonicalTimestamp(record.updatedAt) :
  record.loggedAt ? canonicalTimestamp(record.loggedAt) :
  record.createdOn ? record.createdOn + 'T00:00:00.000Z' : epoch;

export function nextTimestamp(now, record) {
  return canonicalTimestamp(Math.max(+now, record ? Date.parse(recordTime(record)) + 1 : -Infinity));
}
