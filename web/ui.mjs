const paths = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/>',
  home: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  books: '<path d="M4 5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v15H6a2 2 0 0 1-2-2Zm7 0 6-1.5a1.5 1.5 0 0 1 1.8 1.1L22 18.7l-6 1.5ZM4 16h7"/>',
  book: '<path d="M12 6a6 6 0 0 0-4-1.5H3v14h5a6 6 0 0 1 4 1.5 6 6 0 0 1 4-1.5h5v-14h-5A6 6 0 0 0 12 6Zm0 0v14"/>',
  repeat: '<path d="M3 12a9 9 0 1 1 2.8 6.5M3 7v5h5m4-5v5l3 2"/>',
  star: '<path d="m12 3 2.7 5.6 6.2.9-4.4 4.4 1 6.2-5.5-3-5.5 3 1-6.2L3 9.5l6.2-.9Z"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  download: '<path d="M12 4v12m-4-4 4 4 4-4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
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
  shuffle: '<path d="m17 3 4 4-4 4m0 2 4 4-4 4M3 7h3c5 0 7 10 12 10h3M3 17h3c5 0 7-10 12-10h3"/>',
  pencil: '<path d="m14.5 5.5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11ZM13 20h7"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v6m4-6v6"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8m-9 5h4"/>',
  alert: '<path d="M12 8v4m0 4h.01"/><circle cx="12" cy="12" r="9"/>'
};

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/gu, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

export function icon(name, extra = '') {
  return `<svg class="icon ${extra}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name] ?? ''}</svg>`;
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
