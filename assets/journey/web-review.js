/* Web-library state adapter. Standalone reports never load this script. */
(() => {
  'use strict';
  const config = JSON.parse(document.getElementById('web-review-config').textContent);
  const values = Object.assign(Object.create(null), config.state || {});
  let revision = String(config.revision), serial = 0, committed = 0;
  let timer = null, flight = null, problem = '', progress = null, leaving = false;
  const endpoint = config.stateUrl;
  const routeKey = 'web:resume-route';

  function status(message, kind = '') {
    const node = document.querySelector('[data-web-save-status]');
    if (!node) return;
    node.textContent = message;
    node.title = message;
    node.dataset.kind = kind;
    const retry = document.querySelector('[data-web-retry]');
    const reload = document.querySelector('[data-web-reload]');
    if (retry) retry.hidden = kind !== 'error';
    if (reload) reload.hidden = kind !== 'conflict';
  }
  function schedule() {
    serial++;
    if (problem === 'conflict') { status('Changed elsewhere · not saved', 'conflict'); return; }
    status('Saving…', 'saving');
    clearTimeout(timer);
    timer = setTimeout(() => { flush(); }, 250);
  }
  function snapshot() {
    return {state: {...values}, revision, ...(progress ? {progress} : {})};
  }
  async function flush() {
    clearTimeout(timer);
    if (problem === 'conflict') return false;
    if (flight) {
      const ok = await flight;
      return ok && committed < serial ? flush() : ok;
    }
    if (committed === serial) return !problem;
    const version = serial;
    const body = JSON.stringify(snapshot());
    problem = '';
    status('Saving…', 'saving');
    flight = (async () => {
      try {
        const response = await fetch(endpoint, {
          method: 'PUT', credentials: 'same-origin', cache: 'no-store', keepalive: new TextEncoder().encode(body).length < 60000,
          headers: {'Content-Type': 'application/json', 'X-Review-Token': config.token},
          body
        });
        if (response.status === 409 || response.status === 412) {
          problem = 'conflict'; status('Changed elsewhere · not saved', 'conflict'); return false;
        }
        if (!response.ok) throw new Error('Save failed');
        const result = await response.json();
        if (typeof result.revision !== 'string') throw new Error('Missing revision');
        revision = result.revision;
        committed = version;
        status(committed === serial ? 'Saved locally' : 'Saving…', committed === serial ? 'saved' : 'saving');
        return true;
      } catch (_) {
        problem = 'error'; status('Could not save', 'error'); return false;
      }
    })();
    const result = await flight;
    flight = null;
    if (result && committed < serial) return flush();
    return result;
  }

  window.reviewStore = Object.freeze({
    getItem(key) { return Object.hasOwn(values, key) ? values[key] : null; },
    setItem(key, value) {
      value = String(value);
      if (values[key] === value) return true;
      values[key] = value; schedule(); return true;
    },
    removeItem(key) {
      if (Object.hasOwn(values, key)) { delete values[key]; schedule(); }
    },
    setProgress(value) {
      if (value && Number.isInteger(value.reviewed) && Number.isInteger(value.total) &&
          value.reviewed >= 0 && value.reviewed <= value.total &&
          (value.unit === 'findings' || value.unit === 'files')) progress = {...value};
    },
    setFileProgress(value) {
      if (progress?.unit !== 'findings') this.setProgress(value);
    },
    setRoute(route) {
      if (/^(reader(?:\/(?:story|review)\/\d+|\/decision)?|glance|overview|pr\/[^/#?]+|review(?:\/\d+)?)$/.test(route))
        this.setItem(routeKey, route);
    },
    resumeRoute() {
      const route = values[routeKey];
      if (typeof route === 'string' && /^(reader(?:\/(?:story|review)\/\d+|\/decision)?|glance|overview|pr\/[^/#?]+|review(?:\/\d+)?)$/.test(route)) return route;
      // Reports opened before route persistence can still resume a finding.
      for (const [key, value] of Object.entries(values)) {
        if (!key.startsWith('review-map:journey:')) continue;
        try {
          const i = JSON.parse(value).readerCursor?.finding;
          if (Number.isInteger(i) && i >= 0) return 'reader/review/' + i;
        } catch (_) {}
      }
      return null;
    },
    flush
  });

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-web-retry]')?.addEventListener('click', () => { flush(); });
    document.querySelector('[data-web-reload]')?.addEventListener('click', async () => {
      if (confirm('Reload the saved version? Changes in this tab that could not be saved will be discarded.')) {
        leaving = true; location.reload();
      }
    });
    document.querySelectorAll('[data-web-library], [data-web-export]').forEach(link => {
      link.addEventListener('click', async event => {
        if (committed === serial) return;
        event.preventDefault();
        if (await flush()) { leaving = true; location.href = link.href; }
      });
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && committed < serial && !flight) flush();
  });
  addEventListener('pagehide', () => {
    if (committed < serial && !flight && problem !== 'conflict') flush();
  });
  addEventListener('beforeunload', event => {
    if (!leaving && committed < serial) { event.preventDefault(); event.returnValue = ''; }
  });
})();
