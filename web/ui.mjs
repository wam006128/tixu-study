const paths = {
  exam: '<path d="M8 5H6a2 2 0 0 0-2 2v13a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V7a2 2 0 0 0-2-2h-2M8 11h8m-8 5 2 2 5-5"/><rect x="8" y="3" width="8" height="4" rx="1.5"/>',
  sequence: '<path d="M9 6h12M9 12h12M9 18h12M3 5h1v3M3 11h2l-2 3h2M3 17h2v3H3"/>',
  send: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM9 20v-7h6v7"/>',
  books: '<rect x="3" y="4" width="5" height="16" rx="1"/><path d="M8 6h5v14H8M4 8h3m2 8h3M14 6l4-1 4 14-4 1z"/>',
  book: '<path d="M12 6a6 6 0 0 0-4-1.5H3v14h5a6 6 0 0 1 4 1.5 6 6 0 0 1 4-1.5h5v-14h-5A6 6 0 0 0 12 6Zm0 0v14"/>',
  repeat: '<path d="M3 12a9 9 0 1 1 2.8 6.5M3 7v5h5m4-5v5l3 2"/>',
  star: '<path d="m12 3 3 6 6.5.9-4.8 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5-4.8-4.6L9 9Z"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6 6-6-6 6-6"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  cross: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.8" cy="10.8" r="6"/><path d="m15.4 15.4 4.1 4.1"/>',
  file: '<path d="M7 3h7l5 5v13H5V3Zm7 0v5h5M8 12h8m-8 4h6"/>',
  shield: '<path d="m12 3 8 3v6c0 4-3.8 7.5-8 9-4.2-1.5-8-5-8-9V6Zm-3 9 2 2 4-4"/>',
  shuffle: '<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3-2 4-4m4-6c1.2-1.5 2.4-2 4-2h3m-4-4 4 4-4 4"/>',
  pencil: '<path d="m14.5 5.5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11ZM13 20h7"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v6m4-6v6"/>',
  archive: '<path d="M4 9h16v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM9 13h6"/><rect x="2" y="4" width="20" height="5" rx="1.5"/>',
  alert: '<path d="M12 8v4m0 4h.01"/><circle cx="12" cy="12" r="9"/>'
};

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/gu, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

export function icon(name, extra = '') {
  return `<svg class="icon ${extra}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${paths[name] ?? ''}</svg>`;
}

export const routeLink = (path) => '#' + path;
export const bankLink = (id) => '#bank/' + encodeURIComponent(id);
export const action = (name, value = '') => `data-action="${name}" data-value="${esc(value)}"`;

export function button(label, name, { glyph, variant = '', value, disabled = false, more = '' } = {}) {
  return `<button type="button" class="btn ${variant}" ${action(name, value)} ${disabled ? 'disabled' : ''} ${more}>${glyph ? icon(glyph) : ''}<span>${esc(label)}</span></button>`;
}

export function link(label, path, glyph, variant = '') {
  return `<a class="btn ${variant}" href="${path}">${glyph ? icon(glyph) : ''}<span>${esc(label)}</span></a>`;
}

export const shortDate = (value) => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(value);
export const percent = (a, b) => b ? Math.round(a * 100 / b) + '%' : '—';
export const tally = (a) => new Intl.NumberFormat('zh-CN').format(a);

export function empty(glyph, title, help, control = '') {
  return `<div class="empty"><div class="empty-icon">${icon(glyph)}</div><h2>${esc(title)}</h2><p>${esc(help)}</p>${control}</div>`;
}

export function heading(title, meta = '', controls = '', back = '') {
  return `${back}<header class="page-heading"><div><h1>${esc(title)}</h1>${meta ? `<p>${esc(meta)}</p>` : ''}</div><div class="heading-actions">${controls}</div></header>`;
}

export function tag(text, variant = '') {
  return `<span class="tag ${variant}">${esc(text)}</span>`;
}

export function historyLink(label, href = '#library') {
  return `<a class="back-link" href="${href}">${icon('back')} ${esc(label)}</a>`;
}
