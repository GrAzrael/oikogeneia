/* Οικογένεια — Έξοδα: σκανάρισμα αποδείξεων (QR myDATA ή φωτογραφία), λογαριασμοί, μήνας */
'use strict';
const EXP_CATS = {
  'σούπερ μάρκετ': '🛒', 'ρεύμα': '💡', 'νερό': '🚰', 'τηλέφωνο & internet': '📶', 'θέρμανση': '🔥', 'καύσιμα': '⛽',
  'υγεία': '💊', 'παιδί': '🧸', 'σπίτι': '🏠', 'φαγητό έξω': '🍽️', 'ρούχα': '👕', 'αυτοκίνητο': '🚗', 'ταξίδια': '✈️', 'άλλο': '🧾'
};
const EXP_KINDS = ['απόδειξη', 'λογαριασμός', 'τιμολόγιο', 'άλλο'];
const MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
const euro = n => n == null ? '' : Number(n).toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const ym = d => d.toISOString().slice(0, 7);
const monthRange = m => { const [y, mo] = m.split('-').map(Number); return [`${m}-01`, new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 10)]; };
const prevMonth = m => { const [y, mo] = m.split('-').map(Number); return ym(new Date(Date.UTC(y, mo - 2, 1))); };
const nextMonth = m => { const [y, mo] = m.split('-').map(Number); return ym(new Date(Date.UTC(y, mo, 1))); };
const monthName = m => { const [y, mo] = m.split('-').map(Number); return `${MONTHS[mo - 1]} ${y}`; };

/* ---------- QR ---------- */
let jsqrP = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  return jsqrP ||= new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
    s.onload = () => ok(window.jsQR); s.onerror = () => { jsqrP = null; ko(new Error('jsQR')); };
    document.head.append(s);
  });
}
async function findQR(file) {
  if (!file?.type?.startsWith('image/')) return null;
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return null;
  const tryAt = async max => {
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height);
    if ('BarcodeDetector' in window) {
      try { const r = await new BarcodeDetector({ formats: ['qr_code'] }).detect(c); if (r[0]?.rawValue) return r[0].rawValue; } catch (_) { /* συνέχεια με jsQR */ }
    }
    const jsQR = await loadJsQR().catch(() => null);
    if (!jsQR) return null;
    const d = g.getImageData(0, 0, c.width, c.height);
    return jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' })?.data || null;
  };
  for (const max of [1400, 2200, 900]) { const t = await tryAt(max); if (t) return t; }
  return null;
}
const isReceiptUrl = t => { try { const u = new URL(t); return u.protocol === 'https:' && u.hostname.includes('.'); } catch (_) { return false; } };

/* ---------- ΕΞΟΔΑ (καρτέλα) ---------- */
async function money(v) {
  S.month ||= ym(new Date());
  const draw = async () => {
    if (S.seg.money === 'tax') return drawTax();
    const [from, to] = monthRange(S.month), [pf, pt] = monthRange(prevMonth(S.month));
    const [rows, prev, unpaid, pending] = await Promise.all([
      q(sb.from('expenses').select('*,members(name)').gte('doc_date', from).lt('doc_date', to).eq('processed', true).order('doc_date', { ascending: false }).order('created_at', { ascending: false })),
      q(sb.from('expenses').select('total').gte('doc_date', pf).lt('doc_date', pt).eq('processed', true)),
      q(sb.from('expenses').select('*').eq('paid', false).order('due_date')),
      q(sb.from('expenses').select('*').eq('processed', false).order('created_at'))
    ]);
    const total = rows.reduce((s, x) => s + (Number(x.total) || 0), 0), ptotal = prev.reduce((s, x) => s + (Number(x.total) || 0), 0);
    const byCat = {}; rows.forEach(x => byCat[x.category || 'άλλο'] = (byCat[x.category || 'άλλο'] || 0) + (Number(x.total) || 0));
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]), max = cats[0]?.[1] || 1;
    const diff = ptotal ? Math.round((total - ptotal) / ptotal * 100) : null;
    const today = localD();
    v.innerHTML = head() + `
      <div class="row" style="justify-content:space-between;margin-bottom:10px">
        <button type="button" class="btn ghost small" data-mo="-1" aria-label="Προηγούμενος μήνας">‹</button>
        <div class="title" style="text-align:center">${esc(monthName(S.month))}</div>
        <button type="button" class="btn ghost small" data-mo="1" aria-label="Επόμενος μήνας" ${S.month >= ym(new Date()) ? 'disabled' : ''}>›</button>
      </div>
      <div class="card"><div class="meta">Σύνολο μήνα</div><div class="big">${euro(total)}</div>
        ${diff != null ? `<div class="meta">${diff > 0 ? '▲' : diff < 0 ? '▼' : '='} ${Math.abs(diff)}% από ${esc(MONTHS[Number(prevMonth(S.month).slice(5)) - 1])} (${euro(ptotal)})</div>` : ''}
        ${cats.length ? `<div style="margin-top:10px">${cats.map(([c, t]) => `<div style="margin:6px 0">
          <div class="row" style="justify-content:space-between"><span>${EXP_CATS[c] || '🧾'} ${esc(c)}</span><b>${euro(t)}</b></div>
          <div style="height:6px;border-radius:3px;background:var(--green-soft);margin-top:3px"><div style="height:6px;border-radius:3px;background:var(--green-2);width:${Math.max(3, t / max * 100)}%"></div></div></div>`).join('')}</div>` : ''}
      </div>
      ${pending.length ? `<h2>Περιμένουν ανάγνωση (${pending.length})</h2><div class="card row"><div class="grow"><div class="title">${pending.length} ${pending.length === 1 ? 'απόδειξη' : 'αποδείξεις'}</div>
        <div class="meta">Δεν μετράνε ακόμα στα σύνολα</div></div><button type="button" class="btn small" id="readp">🔍 Ανάγνωση</button></div>` : ''}
      ${unpaid.length ? `<h2>Προς πληρωμή</h2><div class="list">${unpaid.map(x => `<div class="card row" data-x="${x.id}" style="cursor:pointer">
        <button class="check" data-pay="${x.id}" aria-label="Πληρώθηκε: ${esc(x.store || x.category)}"></button>
        <div class="grow"><div class="title">${EXP_CATS[x.category] || '🧾'} ${esc(x.store || x.category)}</div>
        <div class="meta" style="${x.due_date && x.due_date < today ? 'color:var(--red)' : ''}">${x.due_date ? (x.due_date < today ? 'έληξε ' : 'λήγει ') + esc(fmtDate(x.due_date)) : 'χωρίς λήξη'}</div></div>
        <div class="big" style="font-size:17px">${euro(x.total)}</div></div>`).join('')}</div>` : ''}
      <h2>Κινήσεις</h2>
      <div class="list">${rows.length ? rows.map(expRow).join('') : '<div class="empty">Δεν υπάρχουν έξοδα αυτόν τον μήνα. Πάτα 📷 για να σκανάρεις μια απόδειξη.</div>'}</div>`;
    $$('[data-mo]', v).forEach(b => b.onclick = () => { S.month = b.dataset.mo === '1' ? nextMonth(S.month) : prevMonth(S.month); draw(); });
    $$('[data-x]', v).forEach(c => c.onclick = () => editExpense(c.dataset.x));
    $$('[data-pay]', v).forEach(b => b.onclick = async e => {
      e.stopPropagation();
      try { await q(sb.from('expenses').update({ paid: true }).eq('id', b.dataset.pay)); toast('Σημειώθηκε ως πληρωμένο'); draw(); } catch (er) { fail(er); }
    });
    const rp = $('#readp', v); if (rp) rp.onclick = () => readExpenses(pending.map(p => p.id), rp);
    fabScan();
  };
  const drawTax = async () => {
    const y = new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0);
    S.taxYear ||= y;
    const rows = await q(sb.from('expenses').select('*,members(name)').eq('tax_relevant', true).gte('doc_date', `${S.taxYear}-01-01`).lt('doc_date', `${S.taxYear + 1}-01-01`).order('doc_date'));
    const total = rows.reduce((s, x) => s + (Number(x.total) || 0), 0);
    v.innerHTML = head() + `
      <div class="row" style="justify-content:space-between;margin-bottom:10px">
        <button type="button" class="btn ghost small" data-y="-1" aria-label="Προηγούμενο έτος">‹</button><div class="title">Έτος ${S.taxYear}</div>
        <button type="button" class="btn ghost small" data-y="1" aria-label="Επόμενο έτος" ${S.taxYear >= new Date().getFullYear() ? 'disabled' : ''}>›</button></div>
      <div class="card"><div class="meta">Ιατρικά και φαρμακείο για τη φορολογική δήλωση</div><div class="big">${euro(total)}</div>
        <div class="meta">${rows.length} παραστατικά</div></div>
      <div class="list">${rows.length ? rows.map(expRow).join('') : '<div class="empty">Καμία ιατρική απόδειξη για αυτό το έτος.</div>'}</div>
      <p class="hint">Οι ηλεκτρονικές αποδείξεις με ΜΑΡΚ φαίνονται και στο myAADE. Κράτα εδώ όσες δεν εμφανίζονται εκεί, για να τις δηλώσεις.</p>`;
    $$('[data-y]', v).forEach(b => b.onclick = () => { S.taxYear += b.dataset.y === '1' ? 1 : -1; draw(); });
    $$('[data-x]', v).forEach(c => c.onclick = () => editExpense(c.dataset.x));
    fabScan();
  };
  const head = () => `<h1>Έξοδα</h1><p class="sub">Αποδείξεις και λογαριασμοί του σπιτιού</p>` + segment('money', [['month', 'Μήνας'], ['tax', 'Για την εφορία']], draw);
  await draw();
}
const expRow = x => `<div class="card row" data-x="${x.id}" style="cursor:pointer">
  <div style="font-size:24px;flex:0 0 auto">${EXP_CATS[x.category] || '🧾'}</div>
  <div class="grow"><div class="title">${esc(x.store || x.category || 'Απόδειξη')}</div>
  <div class="meta">${[fmtDate(x.doc_date), x.category, x.members?.name && 'για ' + x.members.name, x.qr_url && 'QR'].filter(Boolean).map(esc).join(' · ')}</div>
  ${x.confidence === 'χαμηλή' ? '<div class="meta" style="color:var(--amber)">Έλεγξέ την, δεν διαβάστηκε καθαρά</div>' : ''}</div>
  <div class="big" style="font-size:17px">${euro(x.total)}</div></div>`;
function fabScan() {
  $('#view').classList.add('has-fab');
  const b = document.createElement('button'); b.className = 'fab'; b.textContent = '📷'; b.setAttribute('aria-label', 'Σκανάρισμα απόδειξης'); b.onclick = () => scanReceipt();
  $('#view').append(b);
}

/* ---------- σκανάρισμα ---------- */
function scanReceipt() {
  sheet('Νέα απόδειξη', `
    <label for="rf">Φωτογραφία ή PDF</label>
    <input id="rf" name="file" type="file" accept="image/*,application/pdf">
    <p class="hint">Αν η απόδειξη έχει QR, φρόντισε να φαίνεται καθαρά: τα στοιχεία έρχονται ακριβώς από την ηλεκτρονική απόδειξη. Αλλιώς διαβάζεται η φωτογραφία.</p>
    <div class="two"><div><label>Είδος</label><select name="kind">${opt(EXP_KINDS, 'απόδειξη')}</select></div>
    <div><label>Για</label><select name="member_id"><option value="">όλο το σπίτι</option>${memberOpts()}</select></div></div>
    <details style="margin-top:10px"><summary>Καταχώρηση με το χέρι (χωρίς φωτογραφία)</summary>
      <label>Κατάστημα / πάροχος</label><input name="store">
      <div class="two"><div><label>Ποσό (€)</label><input name="total" inputmode="decimal"></div>
      <div><label>Ημερομηνία</label><input type="date" name="doc_date" value="${localD()}"></div></div>
      <label>Κατηγορία</label><select name="category">${opt(Object.keys(EXP_CATS), 'σούπερ μάρκετ')}</select>
    </details>`,
    async (f, form) => {
      const file = f.get('file'), base = { kind: f.get('kind'), member_id: nul(f.get('member_id')) };
      if (!file?.size) {
        if (!num(f.get('total'))) { toast('Βάλε φωτογραφία ή τουλάχιστον το ποσό'); return true; }
        const cat = f.get('category');
        await q(sb.from('expenses').insert({ ...base, store: nul(f.get('store')), total: num(f.get('total')), doc_date: f.get('doc_date') || localD(),
          category: cat, processed: true, tax_relevant: cat === 'υγεία', paid: true }));
        toast('Καταχωρήθηκε'); route(); return;
      }
      const btn = form.querySelector('[type=submit]'); btn.textContent = 'Ψάχνω QR…';
      const qr = await findQR(file);
      let row;
      if (qr && isReceiptUrl(qr)) {
        const dup = await q(sb.from('expenses').select('id').eq('qr_url', qr).limit(1));
        if (dup.length) { toast('Αυτή η απόδειξη έχει ήδη περαστεί'); editExpense(dup[0].id); return true; }
        row = await q(sb.from('expenses').insert({ ...base, qr_url: qr, processed: false }).select().single());
      } else {
        btn.textContent = 'Ανέβασμα…';
        const path = await upload(file, 'receipts');
        row = await q(sb.from('expenses').insert({ ...base, storage_path: path, processed: false }).select().single());
      }
      if (location.hash !== '#/money') location.hash = '#/money';
      await readExpenses([row.id], null, !!qr);
      return true; // το ίδιο φύλλο δείχνει πλέον το αποτέλεσμα
    }, { ok: 'Σκανάρισμα' });
}

/* ανάγνωση: αυτόματα από τη Supabase (Claude API) ή, αν δεν έχει στηθεί, με έτοιμη εντολή στο Claude */
async function readExpenses(ids, btn, fromQr) {
  if (btn) { btn.disabled = true; btn.textContent = 'Διαβάζω…'; }
  toast(fromQr ? 'Βρέθηκε QR, φέρνω την ηλεκτρονική απόδειξη…' : 'Διαβάζω την απόδειξη…');
  const done = [], dup = [], left = [];
  for (const id of ids) {
    try {
      const { data, error } = await sb.functions.invoke('scan-receipt', { body: { expense_id: id } });
      if (error) {
        const body = await error.context?.json?.().catch(() => null);
        if (body?.error === 'duplicate') { dup.push(id); continue; }
        left.push(id); continue;
      }
      if (data?.ok) done.push(data);
      else left.push(id);
    } catch (_) { left.push(id); }
  }
  let claudeLink = '';
  if (left.length) {
    const rows = await q(sb.from('expenses').select('*').in('id', left));
    const lines = await Promise.all(rows.map(async x => `- id ${x.id} · ${x.kind}${x.qr_url ? ` · QR: ${x.qr_url}` : ''}${x.storage_path ? ` · φωτογραφία: ${await signedLong(x.storage_path)}` : ''}`));
    const prompt = `Διάβασε τις αποδείξεις της εφαρμογής «Οικογένεια» που περιμένουν ανάγνωση (expenses, processed = false) και πέρασε στοιχεία, είδη (expense_items) και κατηγορία. Τσέκαρε στη λίστα αγορών ό,τι αγοράστηκε.\n${lines.join('\n')}`;
    claudeLink = 'https://claude.ai/new?q=' + encodeURIComponent(prompt.slice(0, 6000));
  }
  if (btn) { btn.disabled = false; btn.textContent = '🔍 Ανάγνωση'; }
  sheet('Ανάγνωση αποδείξεων', `
    ${done.length ? `<h2 style="margin-top:0">✓ Καταχωρήθηκαν (${done.length})</h2><div class="list">${done.map(d => `<div class="card">
      <div class="title">${EXP_CATS[d.expense.category] || '🧾'} ${esc(d.expense.store || d.expense.category)} · ${euro(d.expense.total)}</div>
      <div class="meta">${[fmtDate(d.expense.doc_date), d.items ? d.items + ' είδη' : '', d.bought ? `✓ ${d.bought} από τη λίστα αγορών` : '', d.expense.due_date && 'λήξη ' + fmtDate(d.expense.due_date)].filter(Boolean).map(esc).join(' · ')}</div>
      ${d.expense.notes ? `<div class="meta">${esc(d.expense.notes)}</div>` : ''}</div>`).join('')}</div>` : ''}
    ${dup.length ? `<p class="hint">${dup.length === 1 ? 'Μία απόδειξη υπήρχε' : dup.length + ' αποδείξεις υπήρχαν'} ήδη και δεν περάστηκε ξανά.</p>` : ''}
    ${left.length ? `<h2>Χρειάζονται το Claude (${left.length})</h2>
      <a class="btn wide" style="display:block;text-align:center;text-decoration:none;margin-top:6px" href="${esc(claudeLink)}" target="_blank" rel="noopener">✨ Ανάγνωση με Claude</a>
      <p class="hint">Ανοίγει το Claude με έτοιμη την εντολή. Πατάς αποστολή και μετά γυρνάς εδώ.</p>` : ''}`,
    null, { after: () => route() });
}

/* ---------- προβολή / διόρθωση ---------- */
async function editExpense(id) {
  const [x, items] = await Promise.all([
    q(sb.from('expenses').select('*').eq('id', id).single()),
    q(sb.from('expense_items').select('*').eq('expense_id', id).order('created_at'))
  ]);
  const url = x.storage_path ? await signed(x.storage_path) : null;
  const bill = x.kind === 'λογαριασμός';
  sheet(x.store || 'Απόδειξη', `
    ${x.qr_url ? `<p class="hint" style="margin-top:0"><a href="${esc(x.qr_url)}" target="_blank" rel="noopener">Άνοιγμα ηλεκτρονικής απόδειξης ↗</a>${x.mark ? ' · ΜΑΡΚ ' + esc(x.mark) : ''}</p>` : ''}
    ${url && !/\.pdf$/i.test(x.storage_path) ? `<img src="${esc(url)}" alt="Φωτογραφία απόδειξης" style="width:100%;max-height:260px;object-fit:contain;border-radius:12px">` : url ? `<p class="hint"><a href="${esc(url)}" target="_blank" rel="noopener">Άνοιγμα PDF ↗</a></p>` : ''}
    <label>Κατάστημα / πάροχος</label><input name="store" value="${esc(x.store)}">
    <div class="two"><div><label>Ποσό (€)</label><input name="total" inputmode="decimal" value="${esc(x.total)}"></div>
    <div><label>Ημερομηνία</label><input type="date" name="doc_date" value="${esc(x.doc_date)}"></div></div>
    <div class="two"><div><label>Κατηγορία</label><select name="category">${opt(Object.keys(EXP_CATS), x.category)}</select></div>
    <div><label>Είδος</label><select name="kind">${opt(EXP_KINDS, x.kind)}</select></div></div>
    <div class="two"><div><label>Για</label><select name="member_id"><option value="">όλο το σπίτι</option>${memberOpts(x.member_id)}</select></div>
    <div><label>Πληρωμή</label><input name="payment" value="${esc(x.payment)}" placeholder="κάρτα, μετρητά…"></div></div>
    ${bill || x.due_date ? `<div class="two"><div><label>Λήξη πληρωμής</label><input type="date" name="due_date" value="${esc(x.due_date)}"></div>
      <div><label>Κατανάλωση</label><input name="consumption" inputmode="decimal" value="${esc(x.consumption)}" placeholder="${esc(x.consumption_unit || 'kWh')}"></div></div>
      ${x.period_from ? `<p class="hint">Περίοδος ${esc(fmtDate(x.period_from))} – ${esc(fmtDate(x.period_to))}${x.account_no ? ' · παροχή ' + esc(x.account_no) : ''}</p>` : ''}` : ''}
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="paid" ${x.paid ? 'checked' : ''} style="width:auto"> Πληρώθηκε</label>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="tax_relevant" ${x.tax_relevant ? 'checked' : ''} style="width:auto"> Για τη φορολογική δήλωση (ιατρικά)</label>
    ${items.length ? `<h2>Είδη (${items.length})</h2><div class="list">${items.map(i => `<div class="row" style="padding:4px 0;border-bottom:1px solid var(--line)">
      <div class="grow"><div>${esc(i.name_clean || i.name)}${i.shopping_item_id ? ' <span class="meta">✓ λίστα</span>' : ''}</div>
      <div class="meta">${i.qty != null ? fmtNum(i.qty) + (i.unit ? ' ' + esc(i.unit) : '') : ''}${i.unit_price != null ? ' × ' + euro(i.unit_price) : ''}</div></div>
      <b>${euro(i.price)}</b></div>`).join('')}</div>` : ''}
    ${x.notes ? `<p class="hint">${esc(x.notes)}</p>` : ''}`,
    async f => {
      const row = { store: nul(f.get('store')), total: num(f.get('total')), doc_date: nul(f.get('doc_date')), category: f.get('category'), kind: f.get('kind'),
        member_id: nul(f.get('member_id')), payment: nul(f.get('payment')), paid: !!f.get('paid'), tax_relevant: !!f.get('tax_relevant') };
      if (f.has('due_date')) { row.due_date = nul(f.get('due_date')); row.consumption = num(f.get('consumption')); }
      await q(sb.from('expenses').update(row).eq('id', x.id));
      toast('Αποθηκεύτηκε'); route();
    }, { del: async () => { if (x.storage_path) await sb.storage.from(BUCKET).remove([x.storage_path]); await q(sb.from('expenses').delete().eq('id', x.id)); route(); } });
}
