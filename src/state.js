export const defaultIdentity = 'I am the type of person who shows up.';

export function createEmptyState(theme = 'auto') {
  return {
    schemaVersion: 1,
    settings: {
      identityLine: defaultIdentity,
      theme,
      location: { latitude: 41.0793, longitude: -85.1394 },
      firstRunPending: true,
    },
    customCategories: [],
    habits: [],
    logs: [],
  };
}
