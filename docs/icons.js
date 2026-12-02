// Counter controls always keep their translated labels. These decorative line
// drawings share one 24 × 24 grid and inherit the control's colour.
const drawings = {
  today: '<path d="m3 10 9-7 9 7v9a1.5 1.5 0 0 1-1.5 1.5h-5v-6h-5v6h-5A1.5 1.5 0 0 1 3 19Z"/>',
  store: '<path d="M4 10v10h16V10M3 9l2-6h14l2 6M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M9 20v-6h6v6"/>',
  stock: '<path d="m3.5 7 8.5-4 8.5 4v10L12 21l-8.5-4Zm.5.2 8 4 8-4M12 11.2v9M8 5l8.5 4"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 7h6m-6 4h6m-6 4h3"/>',
  order: '<path d="M2.5 4h3l2.5 11h10.5l2.5-8H6.3"/><circle cx="9.5" cy="19" r="1.5"/><circle cx="17.5" cy="19" r="1.5"/>',
  trends: '<path d="M4 4v16h16M8 15l4-4 3 2 5-6"/>',
  delivery: '<path d="M3 5h11v12H3Zm11 4h4l3 4v4h-7"/><circle cx="6.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>',
  wallet: '<path d="M4 7V5l12-3 1 4M4 7h15a1 1 0 0 1 1 1v11H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm16 4h-5v4h5"/><path d="M17 13h.1"/>',
  receive: '<path d="M12 2v10m-3.5-3.5L12 12l3.5-3.5M7 7H5L2.8 15v5h18.4v-5L19 7h-2M3 15h5l1.6 2h4.8l1.6-2h5"/>',
  payment: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M6 15h4"/>',
  cash: '<rect x="2" y="5.5" width="20" height="13" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 12h.2m13.6 0h.2"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  save: '<path d="M4 3h13l4 4v14H3V3Zm3 0v6h9V3M7 21v-7h10v7"/>',
  approve: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2.5" width="6" height="3.5" rx="1"/><path d="m8.5 13 2.4 2.4 4.6-5"/>',
  export: '<path d="M14 3h6v6m0-6-9 9m7 1v7H4V6h7"/>',
  catalogue: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  import: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  history: '<path d="M3 11a9 9 0 1 1 1.5 6M3 4v7h7m2-4v5l3 2"/>',
  qr: '<path d="M3 3h6v6H3Zm12 0h6v6h-6ZM3 15h6v6H3Zm12 0h3v3h3m-6 0v3m4 0h2v-2"/>',
  count: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 9h9M7 15h9M10 6l-2 12m8-12-2 12"/>',
  transfer: '<path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  edit: '<path d="m4 15 11-11a2.1 2.1 0 0 1 3 0l2 2a2.1 2.1 0 0 1 0 3L9 20l-6 1Zm9-9 5 5"/>',
  expiry: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M7.5 2.5v5m9-5v5m-13 2h17m-8.5 3V16m0 2h.01"/>',
  compare: '<path d="M3 21h18M5 17v-6h4v6Zm10 0V4h4v13Z"/>',
  print: '<path d="M7 8V3h10v5M7 17H3v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7h-4M7 14h10v7H7Z"/><path d="M17 11h.2"/>',
  bell: '<path d="M5 17h14c-1.8-2-2-3.5-2-7a5 5 0 0 0-10 0c0 3.5-.2 5-2 7Zm5 3a2.2 2.2 0 0 0 4 0"/>',
  barcode: '<path d="M4 8V4h4m8 0h4v4M4 16v4h4m8 0h4v-4M7 8v8m3-8v8m3-8v8m3-8v8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  refresh: '<path d="M20 9a8.4 8.4 0 0 0-14-4L3 8m0-5v5h5m-4 7a8.4 8.4 0 0 0 14 4l3-3m0 5v-5h-5"/>',
  sliders: '<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
};

export function icon(name, size = 20) {
  if (!Object.hasOwn(drawings, name)) throw new Error(`Unknown counter icon: ${name}`);
  return `<svg class="nm-icon nm-icon-${name}" width="${Number(size)}" height="${Number(size)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${drawings[name]}</svg>`;
}
