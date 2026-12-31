(() => {
  // Narrative HTML can contain similarly named elements. Only read data from
  // the inert script blocks emitted by the report assembler.
  const blocks = {
    'scenario-data': 'script#scenario-data[type="application/json"]',
    'diff-data': 'script#diff-data[type="application/json"]',
    'journey-template': 'script#journey-template[type="application/json"]',
    'journey-source': 'script#journey-source[type="text/plain"]'
  };
  const block = id => {
    const node = document.querySelector(blocks[id]);
    if (!node) throw new Error('Missing review data block: ' + id);
    return node.textContent;
  };
  const frame = document.querySelector('iframe#journey-frame');
  const host = frame.parentElement;
  const classic = document.getElementById('classic-report');
  const back = document.createElement('a');
  back.href = '#guided';
  back.textContent = 'Return to guided review';
  back.style.cssText = 'display:block;padding:16px;text-align:center;font-weight:600';
  classic.prepend(back);
  const padding = document.body.style.padding;
  window.openFullReport = () => { location.hash = 'classic'; };
  // Accept both a graph key and an unambiguous PR number from a shared link.
  function linkedPR() {
    const match = /^#pr\/([^/]+)$/.exec(location.hash);
    if (!match) return;
    const id = match[1];
    const exact = data.prs.find(p => p.id === id);
    if (exact) return exact;
    const matches = data.prs.filter(p => p.name.match(/#(\d+)\b/)?.[1] === id);
    if (matches.length === 1) return matches[0];
  }
  // Routes are structural and bounded. Encoded labels may contain spaces or
  // slashes, so split before decoding each segment.
  function validRoute(route) {
    if (typeof route !== 'string' || route.length > 2048 || /[?#\\]/.test(route)) return false;
    const parts = route.split('/');
    const segment = value => {
      try {
        const decoded = decodeURIComponent(value);
        return !!decoded && decoded.length <= 512 && !/[\u0000-\u001f\u007f]/.test(decoded);
      } catch (_) { return false; }
    };
    const number = value => /^(0|[1-9]\d{0,8})$/.test(value || '');
    if (parts[0] === 'reader') {
      if (parts.length === 1) return true;
      const kind = parts[1];
      if (['decision', 'reminders', 'history'].includes(kind)) return parts.length === 2;
      if (['story', 'review'].includes(kind)) return parts.length === 3 && number(parts[2]);
      if (['change', 'goal', 'files', 'findings', 'dismissed', 'scenarios'].includes(kind))
        return parts.length === 3 && segment(parts[2]);
      if (kind === 'stage') return parts.length === 4 && parts.slice(2).every(segment);
      if (kind === 'topic') return parts.length === 5 && parts.slice(2).every(segment);
      if (kind === 'scenario') return parts.length === 4 && segment(parts[2]) && number(parts[3]);
      return false;
    }
    if (['glance', 'overview'].includes(parts[0])) return parts.length === 1;
    if (parts[0] === 'pr') return parts.length === 2 && segment(parts[1]);
    return parts[0] === 'review' && (parts.length === 1 || (parts.length === 2 && number(parts[1])));
  }
  window.isReviewRoute = validRoute;
  function linkedRoute() {
    const route = location.hash.slice(1);
    if (!data.v2?.reader || !route.startsWith('reader') || !validRoute(route)) return null;
    const parts = route.split('/');
    if (parts[1] === 'review' && !data.findings?.[Number(parts[2])]) return null;
    return route;
  }
  function switchReport() {
    const pr = linkedPR();
    const direct = linkedRoute();
    // Earlier standalone readers used the outer hash. Story positions can
    // change on regeneration, so resume at the overview for these bookmarks.
    const oldReader = data.v2?.reader && /^#(?:read\/\d+|overview|decision|review(?:\/\d+)?)$/.test(location.hash);
    const guided = !location.hash || location.hash === '#guided' || !!pr || !!direct || !!oldReader;
    if (guided && !classic.hidden) window.dispatchEvent(new Event('review-map:scenarios'));
    document.body.style.padding = guided ? '0' : padding;
    host.hidden = !guided;
    classic.hidden = guided;
    if (guided) {
      const target = direct || (pr && 'pr/' + pr.id);
      if (target && frame.contentDocument?.getElementById('content') &&
          frame.contentWindow.location.hash !== '#' + target) frame.contentWindow.location.hash = target;
      frame.focus();
    }
    else requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      if (location.hash === '#classic') {
        window.scrollTo(0, 0);
        back.focus();
      } else document.getElementById(location.hash.slice(1))?.scrollIntoView();
    });
  }
  const {title, overview, storageKey, journey} = JSON.parse(block('scenario-data'));
  const data = {title, overview, storageKey, ...journey};
  const diffs = JSON.parse(block('diff-data'));
  for (const file of data.files) file.diff = diffs[file.node][file.index].diff || '';
  // Insert each placeholder once. A diff may itself contain placeholders or HTML.
  const source = block('journey-source');
  const value = JSON.stringify(data).replace(/</g, '\\u003c');
  frame.addEventListener('load', () => {
    const store = window.reviewStore;
    if (store && frame.contentWindow) {
      const w = frame.contentWindow, route = store.resumeRoute();
      if (route && !location.hash) w.location.hash = route;
      w.addEventListener('hashchange', () => {
        store.setRoute(w.location.hash.slice(1));
        // Keep shared deep links aligned with navigation. Ordinary workspace
        // sessions retain their route in the local library.
        if (linkedRoute() && validRoute(w.location.hash.slice(1)) && location.hash !== w.location.hash)
          history.replaceState(history.state, '', location.pathname + location.search + w.location.hash);
      });
    }
    switchReport();
  }, {once:true});
  frame.srcdoc = JSON.parse(block('journey-template')).replace(
    /<\x21--DATA-->|\/\*SCRIPT\*\//g, token => token[0] === '<' ? value : source);
  addEventListener('hashchange', switchReport);
  switchReport();
})();
