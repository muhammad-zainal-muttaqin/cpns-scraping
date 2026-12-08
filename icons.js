const paths = {
  brand:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m10 8-4 4 4 4m4-8 4 4-4 4"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>',
  chart:'<path d="M4 4v16h16M8 16v-3m4 3V8m4 8v-5m4 5V5"/>',
  file:'<path d="M7 3h7l4 4v14H6V3zm7 0v5h4M9 12h6m-6 4h6"/>',
  calendar:'<rect x="4" y="6" width="16" height="15" rx="2"/><path d="M8 3v6m8-6v6M4 11h16m-11 5h2m3 0h2"/>',
  external:'<path d="M13 4h7v7m0-7-8 8m6 1v6H5V6h6"/>',
  moon:'<path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M19 5l-1.4 1.4"/>',
  filter:'<path d="M4 7h16M7 12h10m-7 5h4"/><circle cx="8" cy="7" r="1.8" fill="currentColor"/><circle cx="15" cy="12" r="1.8" fill="currentColor"/>',
  pin:'<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/>',
  briefcase:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M3 12h18m-10 0v2h2v-2"/>',
  building:'<path d="m3 9 9-6 9 6H3Zm2 10h14m-11-9v7m4-7v7m4-7v7M3 21h18"/>',
  money:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01m12 0h.01"/>',
  cap:'<path d="m2 9 10-5 10 5-10 5-10-5Zm4 2v5c4 3 8 3 12 0v-5m4-2v5"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11M4 6h1m-1 6h1m-1 6h1"/>',
  compare:'<rect x="3" y="5" width="7" height="14" rx="1.5"/><rect x="14" y="5" width="7" height="14" rx="1.5"/>',
  save:'<path d="M6 4h12v16l-6-4-6 4z"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  trend:'<path d="m3 17 6-6 4 4 7-9m-6 0h6v6"/>',
  speech:'<path d="M4 5h16v12H9l-5 3V5Zm4 5h8m-8 3h5"/>',
  screen:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  angle:'<path d="m9 5 7 7-7 7"/>',
  sort:'<path d="m7 10 5-5 5 5m-10 4 5 5 5-5"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
};

const cache = Object.create(null);
export function icon(name) {
  return cache[name] ??= `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">${paths[name] || ''}</svg>`;
}
