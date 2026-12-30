'use strict';

const paths = {
  layers: 'm2 7 10-5 10 5-10 5z M2 11l10 5 10-5 M2 15l10 5 10-5',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0m-2 6 6 6',
  branch: 'M6 3v12m0 0c0-6 12 0 12-9 M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  file: 'M5 2h10l4 4v16H5z M14 2v5h5 M8 12h8 M8 16h6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 6v6l4 3',
  arrow: 'M3 12h18m-7-7 7 7-7 7',
  download: 'M12 3v12m-5-5 5 5 5-5 M4 17v4h16v-4',
  moon: 'M21 11a9 9 0 1 1-10-9 7 7 0 0 0 10 9z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M12 1v3m0 16v3 M1 12h3m16 0h3 M4 4l2 2m12 12 2 2 M20 4l-2 2M6 18l-2 2',
  terminal: 'M3 4h18v16H3z m4 5 3 3-3 3 M13 16h4',
  copy: 'M8 8h13v13H8z M16 8V3H3v13h5',
  check: 'M20 6 9 17l-5-5',
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[name] + '"/></svg>';
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const content = document.querySelector('#library-content');
const themeButton = document.querySelector('#theme-toggle');
const media = matchMedia('(prefers-color-scheme: dark)');
let theme;
try { theme = localStorage.getItem('review-map:library:theme'); } catch {}
let explicitTheme = ['light', 'dark'].includes(theme);
if (!explicitTheme) theme = media.matches ? 'dark' : 'light';
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  themeButton.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
  themeButton.setAttribute('aria-label', 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme');
  themeButton.title = themeButton.getAttribute('aria-label');
}
applyTheme();
themeButton.addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  explicitTheme = true;
  try { localStorage.setItem('review-map:library:theme', theme); } catch {}
  applyTheme();
});
media.addEventListener('change', event => {
  if (!explicitTheme) { theme = event.matches ? 'dark' : 'light'; applyTheme(); }
});

const labels = {'in-progress':'In progress','not-started':'Not started',complete:'Complete'};
function statusOf(review) {
  if (Object.hasOwn(labels, review.status)) return review.status;
  const {reviewed = 0, total = 0} = review.progress || {};
  return total > 0 && reviewed >= total ? 'complete' : reviewed > 0 ? 'in-progress' : 'not-started';
}
function progressOf(review) {
  const total = Math.max(0, Number(review.progress?.total) || 0);
  const reviewed = Math.min(total, Math.max(0, Number(review.progress?.reviewed) || 0));
  const unit = review.progress?.unit === 'files' ? 'files' : 'findings';
  return {total, reviewed, unit, percent:total ? Math.round(reviewed / total * 100) : 0};
}
function dateLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, {dateStyle:'medium',timeStyle:'short'}).format(date);
}
function timestamp(value) {
  const n = Date.parse(value || '');
  return Number.isFinite(n) ? n : 0;
}
function safeUrl(value, fallback) {
  try {
    const url = new URL(value || fallback, location.origin);
    if (url.origin === location.origin && /^\/reviews\/[A-Za-z0-9_-]+(?:\/export)?\/?$/.test(url.pathname)) {
      return url.pathname + url.search + url.hash;
    }
  } catch {}
  return fallback;
}
function links(review) {
  const id = encodeURIComponent(String(review.id ?? ''));
  const base = '/reviews/' + id;
  return {review:safeUrl(review.reviewUrl, base), resume:safeUrl(review.resumeUrl, base), export:safeUrl(review.exportUrl, base + '/export')};
}
function prText(review) {
  const prs = Array.isArray(review.prs) ? review.prs : [];
  if (prs.length > 1) return prs.map(pr => pr?.number == null ? String(pr?.title || '') : '#' + pr.number).filter(Boolean).join(' · ');
  return prs.map(pr => {
    const number = pr?.number == null ? '' : '#' + pr.number;
    const title = String(pr?.title || '');
    return number && title.includes(number) ? title : [number, title].filter(Boolean).join(' ');
  }).filter(Boolean).join(' · ');
}
function prMetadataHtml(review) {
  const prs = Array.isArray(review.prs) ? review.prs : [];
  return prs.map(pr => {
    const number = Number.isSafeInteger(pr?.number) && pr.number > 0 ? '#' + pr.number : '';
    const url = typeof pr?.url === 'string' && /^https:\/\/github\.com\/[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*\/pull\/[1-9][0-9]*$/.test(pr.url) &&
      pr.url.endsWith('/' + pr.number) ? pr.url : '';
    const ref = url && number ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(number) + '</a>' : esc(number);
    const title = String(pr?.title || '');
    if (prs.length > 1) return ref || esc(title);
    const at = number ? title.indexOf(number) : -1;
    if (at >= 0 && !/[0-9]/.test(title[at + number.length] || ''))
      return esc(title.slice(0, at)) + ref + esc(title.slice(at + number.length));
    return [ref, esc(title)].filter(Boolean).join(' · ');
  }).filter(Boolean).join(' · ');
}
function prSearch(review) {
  return (Array.isArray(review.prs) ? review.prs : []).map(pr => [pr?.number,pr?.title].join(' ')).join(' ');
}
function metadata(review) {
  const items = [];
  if (review.repository) items.push(icon('branch') + '<span>' + esc(review.repository) + '</span>');
  const prs = prText(review);
  if (prs) items.push(icon('file') + '<span title="' + esc(prSearch(review)) + '">' + prMetadataHtml(review) + '</span>');
  const date = dateLabel(review.updatedAt || review.createdAt);
  if (date) items.push(icon('clock') + '<span title="' + esc(review.updatedAt || review.createdAt) + '">' + 'Updated ' + esc(date) + '</span>');
  return '<div class="meta">' + items.map(item => '<span>' + item + '</span>').join('') + '</div>';
}
function progress(review) {
  const p = progressOf(review);
  if (!p.total) return '';
  return '<div class="progress"><div class="progress-label"><span>' + p.reviewed + ' of ' + p.total + ' ' + p.unit + ' reviewed</span><span>' + p.percent + '%</span></div>' +
    '<div class="progress-track" role="progressbar" aria-label="Review progress" aria-valuemin="0" aria-valuemax="' + p.total + '" aria-valuenow="' + p.reviewed + '"><div class="progress-fill" style="width:' + p.percent + '%"></div></div></div>';
}
function statusBadge(review) {
  const status = statusOf(review);
  return '<span class="status ' + status + '">' + labels[status] + '</span>';
}
function continueCard(review) {
  if (!review) return '';
  return '<section class="continue" aria-labelledby="continue-title"><div class="tile">' + icon('layers') + '</div><div>' +
    '<div class="section-kicker">Continue reviewing</div><h2 id="continue-title">' + esc(review.title || 'Untitled review') + '</h2>' +
    metadata(review) + progress(review) + '</div><a class="primary" href="' + esc(links(review).resume) + '">Resume review ' + icon('arrow') + '</a></section>';
}
function row(review) {
  const urls = links(review);
  return '<article class="review-row"><div class="tile">' + icon('file') + '</div><div class="row-main"><h3><a href="' + esc(urls.review) + '">' + esc(review.title || 'Untitled review') + '</a></h3>' +
    metadata(review) + progress(review) + '</div><div class="row-actions">' + statusBadge(review) +
    '<a class="secondary export" href="' + esc(urls.export) + '" aria-label="Export ' + esc(review.title || 'review') + '">' + icon('download') + 'Export</a></div></article>';
}
function empty() {
  return '<section class="empty"><div class="tile">' + icon('terminal') + '</div><h2>No reviews saved yet</h2>' +
    '<p>Open a generated review folder from your terminal. It will appear here when it is added to this local library.</p>' +
    '<div class="command"><code>pr-review-map open &lt;folder&gt;</code><button class="secondary" type="button" id="copy-command">' + icon('copy') + 'Copy</button></div>' +
    '<p id="copy-feedback" role="status"></p></section>';
}
function shell(reviews) {
  if (!reviews.length) {
    content.innerHTML = empty();
    document.querySelector('#copy-command').addEventListener('click', async () => {
      const feedback = document.querySelector('#copy-feedback');
      try {
        await navigator.clipboard.writeText('pr-review-map open <folder>');
        feedback.textContent = 'Command copied.';
      } catch {
        feedback.textContent = 'Select and copy the command above.';
      }
    });
    return;
  }
  const ordered = [...reviews].sort((a,b) => timestamp(b.updatedAt || b.createdAt) - timestamp(a.updatedAt || a.createdAt));
  const resume = ordered.find(r => statusOf(r) === 'in-progress');
  content.innerHTML = continueCard(resume) +
    '<section aria-labelledby="recent-title"><div class="section-head"><h2 id="recent-title">Recent reviews</h2><span class="count" id="result-count"></span></div>' +
    '<div class="tools"><label class="search">' + icon('search') + '<input id="review-search" type="search" placeholder="Search reviews, repositories or PRs" aria-label="Search reviews"></label>' +
    '<select class="filter" id="status-filter" aria-label="Filter by status"><option value="all">All statuses</option><option value="in-progress">In progress</option><option value="not-started">Not started</option><option value="complete">Complete</option></select></div>' +
    '<div id="review-results"></div></section>';
  const search = document.querySelector('#review-search');
  const filter = document.querySelector('#status-filter');
  const results = document.querySelector('#review-results');
  const count = document.querySelector('#result-count');
  function update() {
    const term = search.value.trim().toLocaleLowerCase();
    const filtered = ordered.filter(r => (filter.value === 'all' || statusOf(r) === filter.value) &&
      (!term || [r.title, r.repository, prSearch(r), r.id].join(' ').toLocaleLowerCase().includes(term)));
    count.textContent = term || filter.value !== 'all' ? filtered.length + ' of ' + ordered.length : ordered.length;
    results.innerHTML = filtered.length ? '<div class="rows">' + filtered.map(row).join('') + '</div>' :
      '<p class="no-results">No reviews match your search and filter.</p>';
  }
  search.addEventListener('input', update);
  filter.addEventListener('change', update);
  update();
}
async function load() {
  content.innerHTML = '<p class="loading">Loading your library…</p>';
  try {
    const response = await fetch('/api/reviews', {cache:'no-store'});
    if (!response.ok) throw new Error('Library request failed');
    const data = await response.json();
    if (!Array.isArray(data.reviews)) throw new Error('Invalid library response');
    shell(data.reviews);
  } catch {
    content.innerHTML = '<section class="empty"><h2>Could not load the library</h2><p>Check that the local Review map server is running.</p><button class="secondary" id="retry" type="button">Try again</button></section>';
    document.querySelector('#retry').addEventListener('click', load);
  }
}
load();
