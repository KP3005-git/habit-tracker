import { localZone } from './sun.js';

const messages = {
  disconnected: 'Not connected',
  ready: 'Connecting…',
  offline: 'Offline. Changes are saved on this device and will sync when you are back.',
  check: 'Check the URL and key.',
};
const time = new Intl.DateTimeFormat('en-US', { timeZone: localZone, hour: 'numeric', minute: '2-digit' });

export function mountSync(sync) {
  const form = document.querySelector('#sync-form');
  const fields = { url: form.elements.url, key: form.elements.key };
  const statusLine = document.querySelector('#sync-status');
  const syncButton = document.querySelector('#sync-now');
  const disconnectButton = document.querySelector('#sync-disconnect');

  function showErrors(errors = {}) {
    for (const [name, field] of Object.entries(fields)) {
      const message = errors[name];
      const error = document.querySelector('#sync-' + name + '-error');
      error.textContent = message ?? '';
      error.hidden = !message;
      if (message) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    }
  }

  let displayed;
  function loadFields() {
    displayed = sync.settings();
    for (const [name, field] of Object.entries(fields)) field.value = displayed[name];
    showErrors();
  }

  loadFields();
  sync.onStatus((status, lastSyncAt) => {
    const settings = sync.settings();
    if (displayed.url !== settings.url || displayed.key !== settings.key) loadFields();
    const disconnected = status === 'disconnected';
    syncButton.disabled = disconnected;
    disconnectButton.disabled = disconnected;
    statusLine.textContent = status === 'synced' ? 'Synced at ' + time.format(new Date(lastSyncAt)) : messages[status];
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const errors = sync.configure(fields.url.value, fields.key.value);
    if (Object.keys(errors).length) {
      showErrors(errors);
      fields[Object.keys(errors)[0]].focus();
    } else {
      loadFields();
    }
  });
  form.addEventListener('input', () => showErrors());
  syncButton.addEventListener('click', () => sync.syncNow());
  disconnectButton.addEventListener('click', () => {
    if (sync.disconnect()) loadFields();
    else statusLine.textContent = 'Could not clear sync settings on this device.';
  });
}
