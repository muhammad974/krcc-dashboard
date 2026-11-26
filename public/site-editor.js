/* KRCC dashboard: "Website editor" page. Edits the public website's texts, lists, images and contact details.
   Talks to the same server: GET /site-defaults.json, GET/POST /api/site, POST /api/upload. */
(() => {
'use strict';
const h = (t, a = {}, ...c) => {
  const e = document.createElement(t);
  for (const k in a) {
    const v = a[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  c.flat(Infinity).forEach(x => { if (x != null && x !== false) e.append(x); });
  return e;
};
const clone = o => JSON.parse(JSON.stringify(o));
const put = (el, ...c) => el.replaceChildren(...c.flat(Infinity).filter(x => x != null && x !== false));
const rid = () => Math.random().toString(36).slice(2, 7);
const isAr = k => /Ar$/.test(k);

async function api(path, opt = {}) {
  const r = await fetch(path, { credentials: 'same-origin', ...opt, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'krcc' } });
  let j = null; try { j = await r.json(); } catch { /* not json */ }
  if (!r.ok) throw new Error(r.status === 401 ? 'Your session ended. Please sign in again.' : (j && j.error) || 'Error ' + r.status);
  return j;
}
const toast = (m, err) => {
  const box = document.getElementById('toasts'); if (!box) return;
  const t = h('div', { class: 'toast' + (err ? ' err' : '') }, m); box.append(t); setTimeout(() => t.remove(), err ? 6000 : 3500);
};

// ---------- what can be edited ----------
const F = (k, l, t = 'text', o) => ({ k, l, t, o });
const ICONS = ['Activity', 'Box', 'Building2', 'CheckCircle2', 'Compass', 'Cpu', 'Droplet', 'Droplets', 'Flame', 'Layers', 'Layout', 'Lock', 'Maximize2', 'Radio', 'Server', 'Settings', 'Shield', 'ShieldAlert', 'ShieldCheck', 'Sparkles', 'Sun', 'Truck', 'Wind', 'Wrench', 'Zap'];
const SECTIONS = ['services', 'materials', 'projects', 'vendors', 'certifications', 'contact', 'about'];
const SCHEMAS = {
  slides: { one: 'slide', label: i => i.titleEn || i.id, rows: [[F('titleEn', 'Title (English)'), F('titleAr', 'Title (Arabic)')], [F('categoryEn', 'Small heading (English)'), F('categoryAr', 'Small heading (Arabic)')], [F('descEn', 'Description (English)', 'area'), F('descAr', 'Description (Arabic)', 'area')], [F('badgeEn', 'Badge (English)'), F('badgeAr', 'Badge (Arabic)')], [F('image', 'Picture', 'image')], [F('targetSection', 'Button opens section', 'select', SECTIONS)]],
    blank: () => ({ id: 'slide-' + rid(), categoryEn: '', categoryAr: '', titleEn: 'New slide', titleAr: '', descEn: '', descAr: '', badgeEn: '', badgeAr: '', image: '', targetSection: 'services' }) },
  divisions: { one: 'division', label: i => `${i.numberPrefix || ''} ${i.titleEn || i.id}`, rows: [[F('titleEn', 'Title (English)'), F('titleAr', 'Title (Arabic)')], [F('shortDescEn', 'Short description (English)', 'area'), F('shortDescAr', 'Short description (Arabic)', 'area')], [F('badgeEn', 'Badge (English)'), F('badgeAr', 'Badge (Arabic)')], [F('numberPrefix', 'Number (01, 02 ...)'), F('iconName', 'Icon', 'select', ICONS)], [F('standardsEn', 'Standards (English)'), F('standardsAr', 'Standards (Arabic)')]],
    blank: w => ({ id: 'division-' + rid(), order: w.length + 1, numberPrefix: String(w.length + 1).padStart(2, '0'), titleEn: 'New division', titleAr: '', shortDescEn: '', shortDescAr: '', iconName: 'Wrench', badgeEn: '', badgeAr: '', standardsEn: '', standardsAr: '' }) },
  services: { one: 'service', label: i => i.titleEn || i.id, rows: [[F('titleEn', 'Title (English)'), F('titleAr', 'Title (Arabic)')], [F('divisionId', 'Belongs to division', 'select', () => S.work.divisions.map(d => [d.id, d.titleEn || d.id])), F('iconName', 'Icon', 'select', ICONS)], [F('shortDescEn', 'Short description (English)', 'area'), F('shortDescAr', 'Short description (Arabic)', 'area')], [F('fullDescEn', 'Full description (English)', 'area'), F('fullDescAr', 'Full description (Arabic)', 'area')], [F('applicationsEn', 'Applications (English)', 'lines'), F('applicationsAr', 'Applications (Arabic)', 'lines')], [F('specsEn', 'Specifications (English)', 'lines'), F('specsAr', 'Specifications (Arabic)', 'lines')], [F('badgeEn', 'Badge (English)'), F('badgeAr', 'Badge (Arabic)')]],
    blank: w => ({ id: 'service-' + rid(), divisionId: (S.work.divisions[0] || {}).id || '', order: w.reduce((m, x) => Math.max(m, +x.order || 0), 0) + 1, titleEn: 'New service', titleAr: '', shortDescEn: '', shortDescAr: '', fullDescEn: '', fullDescAr: '', applicationsEn: [], applicationsAr: [], iconName: 'Wrench', badgeEn: '', badgeAr: '', specsEn: [], specsAr: [] }) },
  materials: { one: 'material group', label: i => i.titleEn || i.id, rows: [[F('titleEn', 'Title (English)'), F('titleAr', 'Title (Arabic)')], [F('descEn', 'Description (English)', 'area'), F('descAr', 'Description (Arabic)', 'area')], [F('itemsEn', 'Items (English)', 'lines'), F('itemsAr', 'Items (Arabic)', 'lines')], [F('type', 'Type', 'select', ['waterproofing', 'earthwork'])], [F('tagEn', 'Tag (English)'), F('tagAr', 'Tag (Arabic)')]],
    blank: () => ({ id: 'material-' + rid(), titleEn: 'New material group', titleAr: '', descEn: '', descAr: '', itemsEn: [], itemsAr: [], type: 'waterproofing', tagEn: '', tagAr: '' }) },
  projects: { one: 'project', label: i => i.titleEn || i.id, sync: ['category', 'categoryLabelEn', 'categoryLabelAr'], rows: [[F('titleEn', 'Title (English)'), F('titleAr', 'Title (Arabic)')], [F('category', 'Category', 'select', ['waterproofing', 'insulation', 'flooring', 'lining', 'concrete']), F('statusEn', 'Status (English)')], [F('categoryLabelEn', 'Category label (English)'), F('categoryLabelAr', 'Category label (Arabic)')], [F('locationEn', 'Location (English)'), F('locationAr', 'Location (Arabic)')], [F('scopeEn', 'Scope of work (English)', 'area'), F('scopeAr', 'Scope of work (Arabic)', 'area')], [F('statusAr', 'Status (Arabic)')], [F('image', 'Picture', 'image')]],
    blank: () => ({ id: 'proj-' + rid(), titleEn: 'New project', titleAr: '', category: 'waterproofing', categoryLabelEn: 'Waterproofing Projects', categoryLabelAr: 'مشاريع العزل المائي', locationEn: '', locationAr: '', scopeEn: '', scopeAr: '', image: '', statusEn: 'Completed', statusAr: 'مكتمل بنجاح' }) },
  vendors: { one: 'vendor', label: i => `${i.number || ''}. ${i.nameEn || i.id}`, sync: ['category', 'categoryLabelEn', 'categoryLabelAr'], rows: [[F('nameEn', 'Name (English)'), F('nameAr', 'Name (Arabic)')], [F('vendorCode', 'Vendor code'), F('number', 'Number', 'number')], [F('codeLabelEn', 'Code label (English)'), F('codeLabelAr', 'Code label (Arabic)')], [F('secondaryCode', 'Second code (optional)'), F('secondaryLabel', 'Second code label (optional)')], [F('category', 'Category', 'select', ['giga-projects', 'energy', 'contractors', 'development'])], [F('categoryLabelEn', 'Category label (English)'), F('categoryLabelAr', 'Category label (Arabic)')]],
    blank: w => { const n = w.reduce((m, x) => Math.max(m, +x.number || 0), 0) + 1; return { id: 'vendor-' + n, number: n, nameEn: 'New vendor', nameAr: '', vendorCode: '', codeLabelEn: 'Vendor Code', codeLabelAr: 'رمز المورد', category: 'contractors', categoryLabelEn: 'Construction & Conglomerates', categoryLabelAr: 'المقاولات والإنشاءات' }; } },
};
SCHEMAS.certificates = { one: 'certificate', label: i => i.titleEn || i.id, rows: [[F('titleEn', 'Title (English)'), F('titleAr', 'Title (Arabic)')], [F('descEn', 'Description (English)', 'area'), F('descAr', 'Description (Arabic)', 'area')], [F('image', 'Certificate picture / scan', 'image')], [F('pdf', 'Certificate PDF (optional download)', 'pdf'), F('validUntil', 'Valid until (optional, e.g. 2027-05-31)')]],
    blank: w => ({ id: 'cert-' + rid(), order: w.reduce((m, x) => Math.max(m, +x.order || 0), 0) + 1, titleEn: 'New certificate', titleAr: '', descEn: '', descAr: '', image: '', pdf: '', validUntil: '' }) };
const LISTS = Object.keys(SCHEMAS);
const TABS = [['texts', 'Texts'], ['slides', 'Hero slides'], ['divisions', 'Service divisions'], ['services', 'Services'], ['materials', 'Materials'], ['projects', 'Projects'], ['vendors', 'Vendors'], ['certificates', 'Certificates'], ['media', 'Images & files'], ['contact', 'Contact details']];
const MEDIA = [['logo', 'Company logo', 'image'], ['heroImage', 'Main hero picture', 'image'], ['aboutImage', 'About section picture', 'image'], ['materialsImage', 'Materials section picture', 'image'], ['profilePdf', 'Company profile (PDF download)', 'pdf']];

// ---------- state ----------
const S = { loaded: false, defaults: null, defT: null, work: null, snap: {}, tab: 'texts', sel: {}, tsec: 'all', tq: '', lq: {}, root: null, bar: null, tabsEl: null, body: null, saving: false };
const flat = (o, p = '', out = {}) => { if (o && typeof o === 'object') for (const k of Object.keys(o)) flat(o[k], p ? p + '.' + k : k, out); else if (typeof o === 'string') out[p] = o; return out; };
const snapOf = k => JSON.stringify(S.work[k]);
const dirty = k => S.snap[k] !== snapOf(k);
const tabDirty = t => t === 'contact' ? dirty('contact') || dirty('texts') : dirty(t);
const anyDirty = () => S.loaded && TABS.some(([t]) => tabDirty(t));
const imgSrc = v => (v || '').startsWith('@asset/') ? '/site-assets/' + v.slice(7) : v || '';

function buildWork(site, keys) {
  const D = S.defaults; S.work = S.work || {};
  for (const k of keys) {
    if (k === 'texts') {
      S.work.texts = { en: { ...S.defT.en }, ar: { ...S.defT.ar } };
      for (const l of ['en', 'ar']) for (const [p, v] of Object.entries((site.texts || {})[l] || {})) if (p in S.defT[l] && typeof v === 'string') S.work.texts[l][p] = v;
    } else if (k === 'media' || k === 'contact') {
      S.work[k] = { ...D[k], ...Object.fromEntries(Object.entries(site[k] || {}).filter(([, v]) => typeof v === 'string' && v)) };
    } else S.work[k] = clone(Array.isArray(site[k]) && site[k].length ? site[k] : D[k]);
    S.snap[k] = snapOf(k);
  }
}

async function load() {
  put(S.root, h('div', { class: 'card' }, 'Loading website content…'));
  try {
    const [defaults, site] = await Promise.all([fetch('/site-defaults.json').then(r => { if (!r.ok) throw new Error('site-defaults.json is missing'); return r.json(); }), api('/api/site')]);
    S.defaults = defaults; S.defT = { en: flat(defaults.texts.en), ar: flat(defaults.texts.ar) };
    buildWork(site || {}, ['texts', 'media', 'contact', ...LISTS]);
    S.loaded = true; draw();
  } catch (e) {
    put(S.root, h('div', { class: 'card' }, h('p', {}, 'Could not load the website editor: ' + e.message), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')));
  }
}

// ---------- saving ----------
function payload(key) {
  const D = S.defaults;
  if (key === 'texts') {
    const o = { en: {}, ar: {} };
    for (const l of ['en', 'ar']) for (const [p, v] of Object.entries(S.work.texts[l])) if (v !== S.defT[l][p]) o[l][p] = v;
    return Object.keys(o.en).length || Object.keys(o.ar).length ? o : null;
  }
  if (key === 'media' || key === 'contact') {
    const o = {}; for (const [k, v] of Object.entries(S.work[key])) { const s = String(v ?? '').trim(); if (s && s !== (D[key][k] || '')) o[k] = s; }
    return Object.keys(o).length ? o : null;
  }
  return JSON.stringify(S.work[key]) === JSON.stringify(D[key]) ? null : S.work[key];
}
function validate(key) {
  if (!LISTS.includes(key)) return '';
  const w = S.work[key], ids = new Set();
  for (const it of w) {
    if (!it.id) return 'An item has no id.';
    if (ids.has(it.id)) return 'Two items share the id "' + it.id + '".';
    ids.add(it.id);
    if (!(it.titleEn || it.nameEn || '').trim()) return 'Every ' + SCHEMAS[key].one + ' needs an English title/name (see "' + it.id + '").';
  }
  if (key === 'services') { const dv = new Set(S.work.divisions.map(d => d.id)); const bad = w.find(s => !dv.has(s.divisionId)); if (bad) return 'Service "' + (bad.titleEn || bad.id) + '" belongs to a division that does not exist.'; }
  if (key === 'divisions') { const used = new Set(S.work.services.map(s => s.divisionId)); const gone = [...used].find(id => !w.some(d => d.id === id)); if (gone) return 'Some services still belong to the division "' + gone + '". Move or delete them first (Services tab).'; }
  if (!w.length) return 'The list cannot be empty. Use "Restore original" instead.';
  return '';
}
async function save(tab) {
  const keys = tab === 'contact' ? ['contact', 'texts'] : [tab];
  if (tab === 'contact') { // keep the phone/email in the translated texts in sync too
    const c = S.work.contact;
    for (const l of ['en', 'ar']) for (const [p, v] of [['company.phone1', c.phone], ['company.phone2', c.phone], ['company.email', c.email]]) if (p in S.defT[l] && v) S.work.texts[l][p] = v;
  }
  for (const k of keys) { const err = validate(k); if (err) { toast(err, true); return; } }
  S.saving = true; updateBar();
  try {
    for (const k of keys) { await api('/api/site', { method: 'POST', body: JSON.stringify({ key: k, value: payload(k) }) }); S.snap[k] = snapOf(k); }
    toast('Saved. The website shows it within about 30 seconds (refresh the website page).');
  } catch (e) { toast('Not saved: ' + e.message, true); }
  S.saving = false; updateBar();
}
async function discard(tab) {
  if (!confirm('Throw away your unsaved changes on this tab?')) return;
  try { const site = await api('/api/site'); buildWork(site || {}, tab === 'contact' ? ['contact', 'texts'] : [tab]); draw(); } catch (e) { toast(e.message, true); }
}

// ---------- upload ----------
const toB64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('Could not read the file')); r.readAsDataURL(b); });
async function shrink(file) {
  const bmp = await createImageBitmap(file); const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('Could not resize the picture')), 'image/jpeg', 0.85));
}
async function uploadFile(file, pdf) {
  const okType = pdf ? file.type === 'application/pdf' : /^image\/(jpeg|png|webp|gif)$/.test(file.type);
  if (!okType) throw new Error(pdf ? 'Please choose a PDF file.' : 'Please choose a JPG, PNG, WEBP or GIF picture.');
  let blob = file;
  if (!pdf && file.type !== 'image/gif' && file.size > 1.5e6) blob = await shrink(file);
  if (blob.size > 5e6) throw new Error('File is too big (max 5 MB).');
  return (await api('/api/upload', { method: 'POST', body: JSON.stringify({ data: await toB64(blob) }) })).url;
}
function picker(accept, pdf, onUrl, label) {
  const inp = h('input', { type: 'file', accept, style: 'display:none' });
  const btn = h('button', { class: 'btn s', type: 'button', onclick: () => inp.click() }, label || 'Upload');
  inp.addEventListener('change', async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    btn.disabled = true; btn.textContent = 'Uploading…';
    try { onUrl(await uploadFile(f, pdf)); toast('Uploaded. Press Save to publish it.'); } catch (e) { toast(e.message, true); }
    btn.disabled = false; btn.textContent = label || 'Upload'; inp.value = '';
  });
  return h('span', {}, inp, btn);
}

// ---------- UI pieces ----------
function updateBar() {
  if (!S.bar) return;
  const t = S.tab, d = tabDirty(t);
  put(S.bar, 
    h('span', { class: 'se-status' + (d ? ' warn' : '') }, S.saving ? 'Saving…' : d ? 'Unsaved changes' : 'All changes saved'),
    h('button', { class: 'btn o', type: 'button', disabled: !d || S.saving, onclick: () => discard(t) }, 'Discard'),
    h('button', { class: 'btn', type: 'button', disabled: !d || S.saving, onclick: () => save(t) }, 'Save changes'));
  if (S.tabsEl) [...S.tabsEl.children].forEach((b, i) => { b.classList.toggle('on', TABS[i][0] === t); b.classList.toggle('dirty', tabDirty(TABS[i][0])); });
}
function field(item, f, key, onChange) {
  const v = item[f.k];
  let el;
  if (f.t === 'area') el = h('textarea', { rows: 4, value: v ?? '', dir: isAr(f.k) ? 'rtl' : null });
  else if (f.t === 'lines') el = h('textarea', { rows: 5, value: (v || []).join('\n'), dir: isAr(f.k) ? 'rtl' : null, placeholder: 'One item per line' });
  else if (f.t === 'number') el = h('input', { type: 'number', value: v ?? '' });
  else if (f.t === 'select') {
    const opts = (typeof f.o === 'function' ? f.o() : f.o).map(o => Array.isArray(o) ? o : [o, o]);
    el = h('select', {}, opts.map(([val, lab]) => h('option', { value: val }, lab))); el.value = v ?? opts[0][0];
  } else if (f.t === 'image') return imageField(item, f, key, onChange);
  else if (f.t === 'pdf') return pdfField(item, f, onChange);
  else el = h('input', { type: 'text', value: v ?? '', dir: isAr(f.k) ? 'rtl' : null });
  const ev = f.t === 'select' ? 'change' : 'input';
  el.addEventListener(ev, () => {
    item[f.k] = f.t === 'lines' ? el.value.split('\n').map(s => s.trim()).filter(Boolean) : f.t === 'number' ? Number(el.value) : el.value;
    const sy = SCHEMAS[key].sync;
    if (sy && f.k === sy[0]) { const o = S.work[key].find(x => x !== item && x[sy[0]] === item[sy[0]]); if (o) { item[sy[1]] = o[sy[1]]; item[sy[2]] = o[sy[2]]; onChange(true); return; } }
    onChange(false);
  });
  return h('label', { class: 'se-f' }, h('span', {}, f.l), el);
}
function imageField(item, f, key, onChange) {
  const prev = h('img', { alt: '' }), info = h('div', { class: 'se-note' });
  const dflt = () => (S.defaults[key].find(x => x.id === item.id) || {}).image;
  const refresh = () => {
    const v = item[f.k] || '', src = imgSrc(v || dflt() || '');
    prev.setAttribute('src', src); prev.style.display = src ? '' : 'none';
    info.textContent = !v ? (key === 'certificates' ? 'No picture uploaded yet. The website keeps its built-in scan (if any).' : 'No picture chosen. A default picture is used.') : v.startsWith('@asset/') ? 'Original website picture' : 'Your uploaded picture';
  };
  refresh();
  const set = v => { item[f.k] = v; refresh(); onChange(false); };
  return h('div', { class: 'se-f' }, h('span', {}, f.l), h('div', { class: 'se-img' }, prev,
    h('div', {}, info, picker('image/jpeg,image/png,image/webp,image/gif', false, set, 'Upload picture'), ' ',
      dflt() ? h('button', { class: 'btn o s', type: 'button', onclick: () => set(dflt()) }, 'Use original') : (key === 'certificates' && item[f.k] ? h('button', { class: 'btn o s', type: 'button', onclick: () => set('') }, 'Remove picture') : null))));
}

function pdfField(item, f, onChange) {
  const box = h('div', {});
  const draw1 = () => {
    const v = item[f.k] || '';
    put(box, v ? h('a', { href: v, target: '_blank', rel: 'noopener' }, 'Current PDF (open)') : h('span', { class: 'se-note' }, 'No PDF uploaded.'), ' ',
      picker('application/pdf', true, u => { item[f.k] = u; draw1(); onChange(false); }, v ? 'Replace PDF' : 'Upload PDF'), ' ',
      v ? h('button', { class: 'btn o s', type: 'button', onclick: () => { item[f.k] = ''; draw1(); onChange(false); } }, 'Remove PDF') : null);
  };
  draw1();
  return h('div', { class: 'se-f' }, h('span', {}, f.l), box);
}

// ---------- tabs ----------
function textsTab() {
  const secs = ['all', ...Object.keys(S.defaults.texts.en)];
  const rows = h('div', {});
  const fill = () => {
    const q = S.tq.trim().toLowerCase(); let n = 0; const out = [];
    for (const p of Object.keys(S.defT.en)) {
      if (S.tsec !== 'all' && p.split('.')[0] !== S.tsec) continue;
      if (q && !(p.toLowerCase().includes(q) || S.work.texts.en[p].toLowerCase().includes(q) || S.work.texts.ar[p].toLowerCase().includes(q))) continue;
      if (++n > 150) break; out.push(textRow(p));
    }
    put(rows, ...(out.length ? out : [h('p', { class: 'se-note' }, 'Nothing matches.')]), n > 150 ? h('p', { class: 'se-note' }, 'Showing the first 150. Narrow the search.') : null);
  };
  const sel = h('select', { onchange: e => { S.tsec = e.target.value; fill(); } }, secs.map(s => h('option', { value: s }, s === 'all' ? 'All sections' : s)));
  sel.value = S.tsec;
  const q = h('input', { type: 'search', placeholder: 'Search any text (English or Arabic)…', value: S.tq, oninput: e => { S.tq = e.target.value; fill(); } });
  fill();
  return h('div', {}, h('div', { class: 'se-tools' }, sel, q), rows);
}
function textRow(p) {
  const one = l => {
    const long = (S.defT[l][p] || '').length > 70 || (S.work.texts[l][p] || '').includes('\n');
    const el = h(long ? 'textarea' : 'input', { value: S.work.texts[l][p], dir: l === 'ar' ? 'rtl' : null, rows: long ? 3 : null, type: long ? null : 'text', 'aria-label': p + ' ' + l });
    el.addEventListener('input', () => { S.work.texts[l][p] = el.value; mark(); updateBar(); });
    return el;
  };
  const en = one('en'), ar = one('ar');
  const edited = () => S.work.texts.en[p] !== S.defT.en[p] || S.work.texts.ar[p] !== S.defT.ar[p];
  const row = h('div', { class: 'se-trow' });
  const reset = h('button', { class: 'btn g s', type: 'button', title: 'Back to original text', onclick: () => { S.work.texts.en[p] = S.defT.en[p]; S.work.texts.ar[p] = S.defT.ar[p]; en.value = S.defT.en[p]; ar.value = S.defT.ar[p]; mark(); updateBar(); } }, 'Reset');
  const mark = () => row.classList.toggle('edited', edited());
  row.append(h('div', { class: 'se-path' }, p, reset), h('div', { class: 'se-pair' }, en, ar)); mark();
  return row;
}
function listTab(key) {
  const sc = SCHEMAS[key], w = S.work[key];
  S.sel[key] = Math.min(S.sel[key] || 0, Math.max(0, w.length - 1));
  const listEl = h('div', { class: 'se-items' }), edEl = h('div', { class: 'card se-ed' });
  const fillList = () => {
    const q = (S.lq[key] || '').toLowerCase();
    put(listEl, ...w.map((it, i) => [it, i]).filter(([it]) => !q || (sc.label(it) + it.id).toLowerCase().includes(q)).map(([it, i]) =>
      h('button', { type: 'button', class: 'se-item' + (i === S.sel[key] ? ' on' : ''), onclick: () => { S.sel[key] = i; fillList(); fillEd(); } }, sc.label(it))));
  };
  const swap = (i, j) => { if (j < 0 || j >= w.length) return; [w[i], w[j]] = [w[j], w[i]]; if ('order' in w[i] && 'order' in w[j]) [w[i].order, w[j].order] = [w[j].order, w[i].order]; S.sel[key] = j; fillList(); fillEd(); updateBar(); };
  function fillEd() {
    const it = w[S.sel[key]]; if (!it) { put(edEl, h('p', { class: 'se-note' }, 'Nothing here yet. Add one.')); return; }
    const i = S.sel[key];
    const onChange = relabel => { if (relabel) fillEd(); fillList(); updateBar(); };
    put(edEl, 
      h('div', { class: 'se-edhead' }, h('b', {}, sc.label(it)), h('span', { class: 'se-note' }, 'id: ' + it.id),
        h('span', { class: 'se-btns' },
          h('button', { class: 'btn o s', type: 'button', onclick: () => swap(i, i - 1) }, 'Move up'),
          h('button', { class: 'btn o s', type: 'button', onclick: () => swap(i, i + 1) }, 'Move down'),
          h('button', { class: 'btn o s', type: 'button', onclick: () => { const c = clone(it); c.id = it.id + '-copy-' + rid(); if (key === 'vendors') { c.number = w.reduce((m, x) => Math.max(m, +x.number || 0), 0) + 1; c.id = 'vendor-' + c.number; } w.splice(i + 1, 0, c); S.sel[key] = i + 1; fillList(); fillEd(); updateBar(); } }, 'Duplicate'),
          h('button', { class: 'btn d s', type: 'button', onclick: () => { const extra = key === 'divisions' ? ' It has ' + S.work.services.filter(s => s.divisionId === it.id).length + ' service(s) that must be moved or deleted first.' : ''; if (!confirm('Delete "' + sc.label(it) + '"?' + extra)) return; w.splice(i, 1); S.sel[key] = Math.max(0, i - 1); fillList(); fillEd(); updateBar(); } }, 'Delete'))),
      ...sc.rows.map(r => h('div', { class: 'se-row' + (r.length > 1 ? ' two' : '') }, r.map(f => field(it, f, key, onChange)))));
  }
  const q = h('input', { type: 'search', placeholder: 'Search…', value: S.lq[key] || '', oninput: e => { S.lq[key] = e.target.value; fillList(); } });
  const add = h('button', { class: 'btn', type: 'button', onclick: () => { w.push(sc.blank(w)); S.sel[key] = w.length - 1; S.lq[key] = ''; q.value = ''; fillList(); fillEd(); updateBar(); } }, '+ Add ' + sc.one);
  const restore = h('button', { class: 'btn g s', type: 'button', onclick: () => { if (!confirm('Replace this whole list with the original website content? (You still need to press Save.)')) return; S.work[key] = clone(S.defaults[key]); S.sel[key] = 0; draw(); } }, 'Restore original list');
  fillList(); fillEd();
  return h('div', { class: 'se-split' }, h('div', {}, h('div', { class: 'se-tools' }, add), q, h('div', { class: 'se-note' }, w.length + ' item(s). Order here = order on the website.'), listEl, restore), edEl);
}
function mediaTab() {
  const m = S.work.media;
  return h('div', { class: 'se-cards' }, MEDIA.map(([k, label, t]) => {
    const pdf = t === 'pdf';
    const body = h('div', {});
    const draw1 = () => {
      const v = m[k] || '', eff = v || S.defaults.media[k] || '';
      put(body, 
        pdf ? h('p', { class: 'se-note' }, v ? h('a', { href: v, target: '_blank', rel: 'noopener' }, 'Current uploaded PDF') : 'Using the original PDF on the website.') : h('img', { src: imgSrc(eff), alt: '', class: 'se-big' }),
        picker(pdf ? 'application/pdf' : 'image/jpeg,image/png,image/webp,image/gif', pdf, u => { m[k] = u; draw1(); updateBar(); }, pdf ? 'Upload PDF' : 'Upload picture'), ' ',
        v ? h('button', { class: 'btn o s', type: 'button', onclick: () => { m[k] = ''; draw1(); updateBar(); } }, 'Use original') : null);
    };
    draw1();
    return h('div', { class: 'card' }, h('b', {}, label), body);
  }));
}
function contactTab() {
  const c = S.work.contact;
  const f = (k, l, hint) => h('label', { class: 'se-f' }, h('span', {}, l), h('input', { type: 'text', value: c[k] || '', dir: 'ltr', oninput: e => { c[k] = e.target.value; updateBar(); } }), h('small', { class: 'se-note' }, hint));
  return h('div', { class: 'card se-ed' },
    f('phone', 'Phone number (as shown)', 'Example: +966 53 036 2363. Used for the Call links, the header, footer and contact section.'),
    f('whatsapp', 'WhatsApp number (digits only)', 'Example: 966530362363. Country code first, no + or spaces.'),
    f('email', 'Email address', 'Shown on the website and used for the email links.'));
}

function draw() {
  const url = (S.work.texts.en['company.websiteUrl'] || '').trim();
  S.bar = h('div', { class: 'se-bar' });
  S.tabsEl = h('div', { class: 'se-tabs', role: 'tablist' }, TABS.map(([t, l]) => h('button', { type: 'button', role: 'tab', class: 'se-tab', onclick: () => { S.tab = t; draw(); } }, l)));
  const t = S.tab;
  S.body = h('div', {}, t === 'texts' ? textsTab() : LISTS.includes(t) ? listTab(t) : t === 'media' ? mediaTab() : contactTab());
  put(S.root, 
    h('div', { class: 'card se-top' }, h('div', {}, h('b', {}, 'Edit your public website'), h('div', { class: 'se-note' }, 'Anything you do not change stays exactly as built. Press "Save changes" on each tab to publish it.' + (url ? '' : ''))), url ? h('a', { class: 'btn o s', href: url, target: '_blank', rel: 'noopener' }, 'Open website') : null, S.bar),
    S.tabsEl, S.body);
  updateBar();
}

// ---------- styles ----------
const css = `.se{display:grid;gap:14px}.se-top{display:flex;gap:12px;align-items:center;flex-wrap:wrap;position:sticky;top:0;z-index:5}.se-top>div:first-child{flex:1;min-width:220px}
.se-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.se-status{font-size:13px;color:var(--mute)}.se-status.warn{color:var(--orange);font-weight:700}
.se-tabs{display:flex;gap:6px;flex-wrap:wrap}.se-tab{border:1px solid var(--bd);background:var(--card);color:var(--text);border-radius:999px;padding:6px 12px;cursor:pointer;font-weight:600}.se-tab.on{background:var(--blue);border-color:var(--blue);color:#fff}.se-tab.dirty::after{content:" •";color:var(--orange)}.se-tab.on.dirty::after{color:#fff}
.se-tools{display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap}.se-tools select{width:auto;min-width:160px}.se-tools input{flex:1;min-width:200px}
.se-trow{border:1px solid var(--bd);border-radius:10px;padding:8px;margin-bottom:8px;background:var(--card)}.se-trow.edited{border-color:var(--orange)}.se-path{font:12px/1.4 monospace;color:var(--mute);margin-bottom:4px;display:flex;justify-content:space-between;align-items:center}
.se-pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}.se-note{font-size:12px;color:var(--mute);margin:4px 0}
.se-split{display:grid;grid-template-columns:280px 1fr;gap:14px;align-items:start}.se-items{display:grid;gap:4px;margin:8px 0;max-height:60vh;overflow:auto}
.se-item{text-align:start;border:1px solid var(--bd);background:var(--card);color:var(--text);border-radius:8px;padding:8px 10px;cursor:pointer}.se-item.on{border-color:var(--blue);box-shadow:inset 3px 0 0 var(--blue)}
.se-edhead{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px}.se-btns{display:flex;gap:6px;flex-wrap:wrap;margin-inline-start:auto}
.se-row{display:grid;gap:10px;margin-bottom:10px}.se-row.two{grid-template-columns:1fr 1fr}.se-f{display:grid;gap:4px}.se-f>span{font-size:12px;font-weight:700;color:var(--mute)}
.se-img{display:flex;gap:12px;align-items:flex-start}.se-img img{width:140px;height:90px;object-fit:cover;border-radius:8px;border:1px solid var(--bd);background:#fff}.se-big{width:100%;max-width:320px;max-height:200px;object-fit:contain;display:block;margin:8px 0;border:1px solid var(--bd);border-radius:8px;background:#fff}
.se-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
@media(max-width:900px){.se-split{grid-template-columns:1fr}.se-row.two,.se-pair{grid-template-columns:1fr}}`;
document.head.append(h('style', {}, css));
window.addEventListener('beforeunload', e => { if (anyDirty()) { e.preventDefault(); e.returnValue = ''; } });

window.SiteEditor = {
  view() { if (!S.root) S.root = h('div', { class: 'se' }); if (S.loaded) draw(); else load(); return S.root; },
  _S: S, _payload: payload, _validate: validate, _save: save,
};
})();
