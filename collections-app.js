/*
 * תכל'ס — "ניהול פיננסי" (finance management). File name kept as collections-* so links don't break.
 *
 * Data shape mirrors the Monday board "ניהול לקוחות - חדש" and its payment sub-items
 * (the "ניהול גבייה מלקוחות" part) — structure only, never real data in code:
 *   client level : מקור תקציב · מה נמכר · עלות כוללת · סכום ששולם · יתרה לגבייה
 *   payment lines: שם (תשלום N) · תאריך תשלום · סכום לתשלום · סטטוס חשבונית · סטטוס תשלום
 *                  · עבר לחשבון המשותף · שוטף · הערות
 *   "סכום ששולם" = sum of lines whose payment status is "שולם" (same formula as Monday).
 *   "עלות כוללת" = the deal amount in the client file (edited on the Clients page — single source).
 *
 * Storage: own key, own backup file (kind "tachles-finance"). Old "גבייה" data / backup files
 * ({terms, lines}) are converted automatically, so earlier backups still import.
 * Visible to the "ניהול" and "פיננסים" profiles only (convenience separation, not security).
 * No network calls, no keys, no writes to Monday.
 */
(function () {
  "use strict";

  const CLIENTS_KEY = "tachles-clients-static-v1";
  const FIN_KEY = "tachles-finance-static-v1";
  const OLD_COL_KEY = "tachles-collections-static-v1"; // previous "גבייה" model — read once for migration
  const { demoClients, newId } = window.TachlesDemo;

  // Labels and colours exactly as on the Monday board.
  const PAYMENT = {
    "לפני פעילות": "#fdab3d",
    "בוצע הפעילות": "#9d50dd",
    "מחכה לתשלום": "#007eb5",
    "שולם": "#037f4c",
    "סגירת חשבון": "#c4c4c4",
    "באיחור": "#df2f4a",
  };
  const INVOICE = {
    "לפני שליחה": "#df2f4a",
    "הונפקה חשבונית": "#037f4c",
    "נשלחה קבלה": "#c4c4c4",
    "חשבון סגור": "#00c875",
    "לא נשלחה": "#fdab3d",
  };
  const SHARED = { "לא עבר": "#fdab3d", "עבר": "#00c875" };
  const BUDGET = ["גפ״ן", "תל״ן", "משולב", "אחר"];
  const SOLD = ["סדנת שיא", "תוכנית תהליכית", "תוכנית קצרה", "השתלמות מורים"];
  const OPEN_PAY = ["לפני פעילות", "בוצע הפעילות", "מחכה לתשלום", "באיחור"];

  // ---------------------------------------------------------------- helpers
  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, "0");
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const addDays = (iso, n) => {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const addMonths = (iso, n) => {
    const d = new Date(iso.slice(0, 8) + "01T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return d.toISOString().slice(0, 8) + pad(Math.min(Number(iso.slice(8, 10)), last));
  };
  const monthEnd = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const MN = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
  const monthLabel = (ym) => `${MN[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
  const dm = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}` : "");
  const ils = (v) => `${v < 0 ? "-" : ""}₪${Math.abs(Math.round(v || 0)).toLocaleString("en-US")}`;
  const pct = (v) => `${Math.round((v || 0) * 100)}%`;
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
  const termsDays = (txt) => {
    const m = /(\d{1,3})/.exec(String(txt || ""));
    return m ? Number(m[1]) : undefined;
  };
  const chip = (label, color) => (label ? `<span class="fx-chip" style="background:${color}">${esc(label)}</span>` : "");
  function readJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }
  function writeJson(key, v) {
    try {
      localStorage.setItem(key, JSON.stringify(v));
      return true;
    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------- data
  function loadClients() {
    const d = readJson(CLIENTS_KEY);
    if (Array.isArray(d)) return d;
    const seed = demoClients();
    writeJson(CLIENTS_KEY, seed);
    return seed;
  }
  const budgetFromText = (t) => {
    const s = (t || "").replace(/["״׳']/g, "");
    return /גפן/.test(s) && /תלן/.test(s) ? "משולב" : /גפן/.test(s) ? "גפ״ן" : /תלן/.test(s) ? "תל״ן" : "";
  };
  const soldFromProgram = (p) => SOLD.find((x) => (p || "").includes(x)) || "";
  const textTerms = (c) => {
    const m = /שוטף\s*\+\s*(\d{1,3})/.exec(c.paymentTerms || "");
    return m ? Number(m[1]) : undefined;
  };
  function baseClients(clients) {
    const out = {};
    clients.forEach((c) => (out[c.id] = { budget: budgetFromText(c.paymentTerms), sold: soldFromProgram(c.program), termsDays: textTerms(c) }));
    return out;
  }

  /** Demo payment schedules (invented), shaped like Monday's "תשלום 1..N" sub-items. */
  function demoFinance(clients) {
    const today = todayIso();
    const payments = [];
    clients.forEach((c) => {
      const total = Number(c.totalAmount) || 0;
      if (!total) return;
      const n = Number(c.totalSessions) > 3 ? 3 : 1;
      const start = c.startDate || today;
      for (let i = 0; i < n; i++) {
        const date = addMonths(monthEnd(start.slice(0, 7)), i);
        let pay = "לפני פעילות", inv = "לפני שליחה", shared = "לא עבר";
        if (c.payment === "paid") (pay = "שולם"), (inv = "נשלחה קבלה"), (shared = "עבר");
        else if (c.payment === "partial") {
          if (i === 0) (pay = "שולם"), (inv = "הונפקה חשבונית"), (shared = "עבר");
          else if (i === 1) (pay = date < today ? "באיחור" : "מחכה לתשלום"), (inv = "הונפקה חשבונית");
        } else if (c.payment === "awaiting" && i === 0) (pay = date < today ? "בוצע הפעילות" : "מחכה לתשלום"), (inv = date < today ? "לפני שליחה" : "הונפקה חשבונית");
        const amount = i === n - 1 ? total - Math.round(total / n) * (n - 1) : Math.round(total / n);
        payments.push({ id: newId(), clientId: c.id, name: `תשלום ${i + 1}`, date, amount, invoice: inv, payment: pay, shared, terms: "", notes: "(דמה)" });
      }
    });
    return { kind: "tachles-finance", version: 1, yearTarget: 120000, clients: baseClients(clients), payments };
  }

  /** Old "גבייה" model ({terms, lines:[{clientId, month, amount, stage, invoiceNo}]}) → new model. */
  function migrateOld(old, clients) {
    const MAP = {
      "not-invoiced": ["לפני פעילות", "לפני שליחה", "לא עבר"],
      invoiced: ["מחכה לתשלום", "הונפקה חשבונית", "לא עבר"],
      paid: ["שולם", "הונפקה חשבונית", "לא עבר"],
      shared: ["שולם", "הונפקה חשבונית", "עבר"],
      receipt: ["שולם", "נשלחה קבלה", "עבר"],
    };
    const counter = {};
    const payments = (old.lines || [])
      .filter((l) => l && l.clientId && /^\d{4}-\d{2}$/.test(l.month))
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((l) => {
        counter[l.clientId] = (counter[l.clientId] || 0) + 1;
        const [payment, invoice, shared] = MAP[l.stage] || MAP["not-invoiced"];
        return { id: l.id || newId(), clientId: l.clientId, name: `תשלום ${counter[l.clientId]}`, date: monthEnd(l.month), amount: Number(l.amount) || 0, invoice, payment, shared, terms: "", notes: l.invoiceNo ? `חשבונית ${l.invoiceNo}` : l.note || "" };
      });
    const cl = baseClients(clients);
    Object.keys(old.terms || {}).forEach((id) => {
      if (!cl[id]) cl[id] = { budget: "", sold: "" };
      cl[id].termsDays = Number(old.terms[id]);
    });
    return { kind: "tachles-finance", version: 1, yearTarget: 0, clients: cl, payments };
  }

  const validFin = (d) => d && Array.isArray(d.payments) && d.clients && typeof d.clients === "object";
  function loadFin(clients) {
    const d = readJson(FIN_KEY);
    if (validFin(d)) return d;
    const old = readJson(OLD_COL_KEY);
    const seed = old && Array.isArray(old.lines) && old.lines.length ? migrateOld(old, clients) : demoFinance(clients);
    // Settings may have saved payment terms before this page was ever opened → keep them.
    if (d && d.clients && typeof d.clients === "object")
      Object.keys(d.clients).forEach((id) => (seed.clients[id] = Object.assign({}, seed.clients[id] || {}, d.clients[id])));
    writeJson(FIN_KEY, seed);
    return seed;
  }

  let clients = [];
  let fin = null;
  let saveOk = true;
  const ui = { open: new Set(), filter: "all", q: "" };
  const save = () => {
    saveOk = writeJson(FIN_KEY, fin);
    render();
  };

  // ---------------------------------------------------------------- model
  const cInfo = (id) => fin.clients[id] || (fin.clients[id] = { budget: "", sold: "" });
  const clientTerms = (id) => {
    const c = fin.clients[id];
    return c && c.termsDays !== undefined && c.termsDays !== null && c.termsDays !== "" ? Number(c.termsDays) : undefined;
  };
  function lineTerms(p) {
    const own = termsDays(p.terms);
    return own !== undefined ? own : clientTerms(p.clientId);
  }
  /** Expected money-in date = payment date + "שוטף" days (line's own value, else the client's). */
  const expected = (p) => (isDate(p.date) && lineTerms(p) !== undefined ? addDays(p.date, lineTerms(p)) : isDate(p.date) ? p.date : "");
  const isLate = (p, today) => p.payment === "באיחור" || (["מחכה לתשלום", "בוצע הפעילות"].includes(p.payment) && expected(p) && expected(p) < today);
  const nameOf = (id) => (clients.find((c) => c.id === id) || { name: "(לקוח שנמחק)" }).name;

  function model() {
    const today = todayIso();
    const rows = clients.map((c) => {
      const ps = fin.payments.filter((p) => p.clientId === c.id).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      const total = Number(c.totalAmount) || 0; // עלות כוללת
      const paid = ps.filter((p) => p.payment === "שולם").reduce((a, p) => a + (Number(p.amount) || 0), 0); // סכום ששולם (Monday formula)
      const scheduled = ps.reduce((a, p) => a + (Number(p.amount) || 0), 0);
      const late = ps.filter((p) => isLate(p, today));
      const next = ps.find((p) => OPEN_PAY.includes(p.payment));
      const live = c.sessions.filter((s) => s.status !== "cancelled");
      const done = live.filter((s) => s.status === "done").length;
      const info = cInfo(c.id);
      let status = ["אין לוח תשלומים", "#c4c4c4"];
      if (ps.length) {
        if (total && paid >= total) status = ["שולם במלואו", PAYMENT["שולם"]];
        else if (late.length) status = ["באיחור", PAYMENT["באיחור"]];
        else if (ps.some((p) => p.payment === "מחכה לתשלום" || p.payment === "בוצע הפעילות")) status = ["מחכה לתשלום", PAYMENT["מחכה לתשלום"]];
        else if (paid > 0) status = ["שולם חלקית", "#579bfc"];
        else status = ["לפני פעילות", PAYMENT["לפני פעילות"]];
      }
      return { c, ps, total, paid, balance: total - paid, scheduled, late, next, done, ordered: Number(c.totalSessions) || live.length, info, status };
    });

    const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
    const all = fin.payments;
    const late = all.filter((p) => isLate(p, today));
    const toInvoice = all.filter((p) => ["בוצע הפעילות", "מחכה לתשלום", "באיחור"].includes(p.payment) && ["לפני שליחה", "לא נשלחה"].includes(p.invoice));
    const notShared = all.filter((p) => p.payment === "שולם" && p.shared !== "עבר");

    const cash = new Map();
    all.filter((p) => OPEN_PAY.includes(p.payment) && expected(p)).forEach((p) => {
      const k = expected(p).slice(0, 7);
      cash.set(k, (cash.get(k) || 0) + (Number(p.amount) || 0));
    });

    const checks = [];
    rows.forEach((r) => {
      if (!r.ps.length && r.total) checks.push([r.c.name, "אין לוח תשלומים (אין שורות תשלום)"]);
      if (r.ps.length && r.total && Math.abs(r.scheduled - r.total) > 1) checks.push([r.c.name, `סכום שורות התשלום ${ils(r.scheduled)} ≠ עלות כוללת ${ils(r.total)}`]);
      if (r.ps.length && !r.total) checks.push([r.c.name, "אין עלות כוללת בתיק הלקוח"]);
      if (r.ps.some((p) => OPEN_PAY.includes(p.payment) && lineTerms(p) === undefined)) checks.push([r.c.name, 'חסר "שוטף" — אין צפי תשלום']);
      if (!r.info.budget) checks.push([r.c.name, "חסר מקור תקציב"]);
    });
    toInvoice.forEach((p) => checks.push([nameOf(p.clientId), `${p.name}: "${p.payment}" אבל החשבונית "${p.invoice}"`]));
    notShared.forEach((p) => checks.push([nameOf(p.clientId), `${p.name}: שולם ועוד לא עבר לחשבון המשותף`]));

    return { today, rows, total: sum((r) => r.total), paid: sum((r) => r.paid), balance: sum((r) => r.balance), late, lateSum: late.reduce((a, p) => a + (Number(p.amount) || 0), 0), toInvoice, cash, checks };
  }

  // ---------------------------------------------------------------- UI
  function tile(label, value, sub, progress, color, tone) {
    const c = tone === "bad" ? "var(--red)" : tone === "warn" ? "var(--amber)" : "inherit";
    return `<div class="panel"><div class="small muted">${label}</div><div class="num" style="font-size:22px;font-weight:700;color:${c}">${value}</div>${
      progress != null ? `<div class="sc-bar"><span style="width:${Math.min(100, Math.round(progress * 100))}%;background:${color || "#0f766e"}"></span></div>` : ""
    }${sub ? `<div class="small muted">${sub}</div>` : ""}</div>`;
  }
  const sel = (attrs, opts, value, colors) =>
    `<select class="field fx-sel" ${attrs} ${colors && colors[value] ? `style="border-inline-start:6px solid ${colors[value]}"` : ""}>${opts
      .map((o) => `<option value="${esc(o)}" ${o === value ? "selected" : ""}>${esc(o || "—")}</option>`)
      .join("")}</select>`;

  function paymentsTable(r) {
    const today = todayIso();
    const lines = r.ps
      .map((p) => {
        const ct = clientTerms(p.clientId);
        return `<tr class="${isLate(p, today) ? "fx-late" : ""}">
        <td><input class="field fx-in" data-p="${esc(p.id)}" data-f="name" value="${esc(p.name)}" maxlength="40" style="width:90px"></td>
        <td><input class="field fx-in" type="date" data-p="${esc(p.id)}" data-f="date" value="${esc(p.date || "")}"></td>
        <td><input class="field fx-in num" type="number" min="0" data-p="${esc(p.id)}" data-f="amount" value="${esc(p.amount)}" style="width:90px"></td>
        <td>${sel(`data-p="${esc(p.id)}" data-f="invoice"`, Object.keys(INVOICE), p.invoice, INVOICE)}</td>
        <td>${sel(`data-p="${esc(p.id)}" data-f="payment"`, Object.keys(PAYMENT), p.payment, PAYMENT)}</td>
        <td>${sel(`data-p="${esc(p.id)}" data-f="shared"`, Object.keys(SHARED), p.shared, SHARED)}</td>
        <td><input class="field fx-in" data-p="${esc(p.id)}" data-f="terms" value="${esc(p.terms || "")}" placeholder="${ct !== undefined ? "+" + ct : ""}" maxlength="20" style="width:70px"></td>
        <td class="small num nowrap">${expected(p) ? dm(expected(p)) : "—"}</td>
        <td><input class="field fx-in" data-p="${esc(p.id)}" data-f="notes" value="${esc(p.notes || "")}" maxlength="200" style="min-width:110px"></td>
        <td><button class="g-mini danger" data-del-pay="${esc(p.id)}" aria-label="מחיקת תשלום">✕</button></td></tr>`;
      })
      .join("");
    return `<div class="g-scroll"><table class="g-table fx-pays"><thead><tr><th>שם</th><th>תאריך תשלום</th><th>סכום לתשלום</th><th>סטטוס חשבונית</th><th>סטטוס תשלום</th><th>עבר לחשבון המשותף</th><th>שוטף</th><th>צפי כניסה</th><th>הערות</th><th></th></tr></thead>
      <tbody>${lines || '<tr><td colspan="10" class="small muted">אין שורות תשלום.</td></tr>'}</tbody></table></div>`;
  }

  function clientRow(r) {
    const open = ui.open.has(r.c.id);
    const paidPct = r.total ? r.paid / r.total : 0;
    const progPct = r.ordered ? r.done / r.ordered : 0;
    return `<details class="card fx-client" data-client="${esc(r.c.id)}" ${open ? "open" : ""}>
      <summary>
        <span class="fx-name">${esc(r.c.name)} ${chip(r.status[0], r.status[1])}</span>
        <span class="fx-col"><span class="small muted">שולם</span><span class="num small">${ils(r.paid)} / ${ils(r.total)}</span><span class="sc-bar"><span style="width:${Math.min(100, Math.round(paidPct * 100))}%;background:#037f4c"></span></span></span>
        <span class="fx-col"><span class="small muted">תוכנית</span><span class="num small">${r.done}/${r.ordered} מפגשים</span><span class="sc-bar"><span style="width:${Math.min(100, Math.round(progPct * 100))}%;background:#7c3aed"></span></span></span>
        <span class="fx-col"><span class="small muted">יתרה לגבייה</span><span class="num" style="font-weight:600">${ils(r.balance)}</span></span>
        <span class="fx-col"><span class="small muted">תשלום הבא</span><span class="num small">${r.next ? `${dm(r.next.date)} · ${ils(r.next.amount)}` : "—"}</span></span>
      </summary>
      <div class="fx-body">
        <div class="fx-fields">
          <label class="small">מקור תקציב ${sel(`data-c="${esc(r.c.id)}" data-f="budget"`, [""].concat(BUDGET), r.info.budget || "")}</label>
          <label class="small">מה נמכר ${sel(`data-c="${esc(r.c.id)}" data-f="sold"`, [""].concat(SOLD), r.info.sold || "")}</label>
          <label class="small">שוטף + <input class="field fx-in num" type="number" min="0" max="365" data-c="${esc(r.c.id)}" data-f="termsDays" value="${r.info.termsDays != null ? esc(r.info.termsDays) : ""}" style="width:70px"> ימים (ללקוח)</label>
          <span class="small muted">עלות כוללת ${ils(r.total)} — נערכת ב<a href="./clients.html">תיק הלקוח</a></span>
        </div>
        ${paymentsTable(r)}
        <div class="btns"><button class="g-mini" data-add-pay="${esc(r.c.id)}">+ תשלום</button>${
          r.total && !r.ps.length ? `<button class="g-mini" data-split="${esc(r.c.id)}">יצירת לוח תשלומים (3 תשלומים)</button>` : ""
        }</div>
      </div></details>`;
  }

  function render() {
    const s = window.TachlesGate && window.TachlesGate.session && window.TachlesGate.session();
    const restricted = s && s.profile !== "admin" && s.profile !== "finance";
    $("#restricted").hidden = !restricted;
    $("#content").hidden = !!restricted;
    if (restricted) return;

    const m = model();
    $("#saveErr").hidden = saveOk;
    const target = Number(fin.yearTarget) || 0;
    $("#target").value = target || "";
    $("#stats").innerHTML =
      tile("עלות כוללת (חוזים)", ils(m.total), target ? `יעד שנתי ${ils(target)} · ${pct(m.total / target)}` : "לא הוגדר יעד שנתי", target ? m.total / target : null) +
      tile("סכום ששולם", ils(m.paid), `${pct(m.total ? m.paid / m.total : 0)} מהחוזים`, m.total ? m.paid / m.total : null, "#037f4c") +
      tile("יתרה לגבייה", ils(m.balance), "עלות כוללת פחות ששולם") +
      tile("באיחור", ils(m.lateSum), `${m.late.length} תשלומים`, null, null, m.late.length ? "bad" : undefined) +
      tile("לשלוח חשבונית", String(m.toInvoice.length), "פעילות בוצעה / ממתין, חשבונית לא יצאה", null, null, m.toInvoice.length ? "warn" : undefined);

    const counts = { all: m.rows.length, late: m.rows.filter((r) => r.late.length).length, open: m.rows.filter((r) => r.balance > 0).length, done: m.rows.filter((r) => r.total && r.paid >= r.total).length };
    const F = [["all", "הכל"], ["late", "באיחור"], ["open", "יתרה פתוחה"], ["done", "שולם במלואו"]];
    $("#filters").innerHTML =
      F.map(([k, l]) => `<button class="dc-f${ui.filter === k ? " on" : ""}" data-filter="${k}">${l} ${counts[k]}</button>`).join("") +
      `<input id="fq" class="field" type="search" placeholder="חיפוש לקוח…" value="${esc(ui.q)}" style="width:180px;padding:4px 8px">`;
    const list = m.rows
      .filter((r) => (ui.filter === "all" ? true : ui.filter === "late" ? r.late.length : ui.filter === "open" ? r.balance > 0 : r.total && r.paid >= r.total))
      .filter((r) => !ui.q || r.c.name.includes(ui.q))
      .sort((a, b) => b.late.length - a.late.length || b.balance - a.balance);
    $("#clientsFin").innerHTML = list.length ? list.map(clientRow).join("") : '<div class="card empty">אין לקוחות שמתאימים לסינון.</div>';

    const months = [...m.cash.keys()].sort();
    const max = Math.max(1, ...m.cash.values());
    $("#cash").innerHTML = months.length
      ? `<ul class="cl-bars">${months
          .map((k) => `<li><span class="cl-bl">${monthLabel(k)}</span><span class="cl-bt"><span class="cl-bf ${k < m.today.slice(0, 7) ? "cl-bf-late" : ""}" style="width:${Math.max(3, Math.round((m.cash.get(k) / max) * 100))}%"></span></span><span class="num cl-bv">${ils(m.cash.get(k))}</span></li>`)
          .join("")}</ul><p class="small muted" style="margin:6px 0 0">צפי = תאריך התשלום + "שוטף". אדום = חודש שכבר עבר.</p>`
      : '<p class="small muted" style="margin:0">אין תשלומים פתוחים.</p>';
    $("#checksCount").textContent = `(${m.checks.length})`;
    $("#checks").innerHTML = m.checks.length
      ? `<ul class="op-alerts" style="border:0">${m.checks.map(([n, t]) => `<li><span class="op-sev" style="background:#f59e0b"></span><div class="flex1"><div style="font-weight:500">${esc(n)}</div><div class="small muted">${esc(t)}</div></div></li>`).join("")}</ul>`
      : '<p class="small muted" style="margin:0">אין פערים ✓</p>';
  }

  // ---------------------------------------------------------------- backup
  function exportFin() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(fin, null, 2)], { type: "application/json" }));
    a.download = `tachles-finance_${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importFin(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(String(r.result));
        let next;
        if (validFin(d) && d.payments.every((p) => p && typeof p.clientId === "string" && PAYMENT[p.payment] && INVOICE[p.invoice])) next = d;
        else if (d && Array.isArray(d.lines) && d.terms && typeof d.terms === "object") next = migrateOld(d, clients); // old "ייצוא גבייה" file
        else throw new Error("format");
        if (!confirm(`לייבא ${next.payments.length} שורות תשלום${next === d ? "" : " (מקובץ גבייה ישן — יומר למבנה החדש)"}? הנתונים הפיננסיים בדפדפן הזה יוחלפו.`)) return;
        fin = next;
        save();
      } catch (e) {
        alert('הקובץ לא תקין — צריך קובץ שיוצא מעמוד "ניהול פיננסי" (או קובץ "ייצוא גבייה" ישן).');
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- events
  document.addEventListener(
    "toggle",
    (e) => {
      const t = e.target;
      if (t.matches && t.matches("details[data-client]")) t.open ? ui.open.add(t.dataset.client) : ui.open.delete(t.dataset.client);
    },
    true,
  );
  document.addEventListener("input", (e) => {
    if (e.target.id !== "fq") return;
    ui.q = e.target.value.trim();
    const pos = e.target.selectionStart;
    render();
    const f = $("#fq");
    f.focus();
    f.setSelectionRange(pos, pos);
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    const d = t.dataset || {};
    if (d.p) {
      const p = fin.payments.find((x) => x.id === d.p);
      if (!p) return;
      const v = t.value;
      if (d.f === "amount") p.amount = Math.max(0, Number(v) || 0);
      else if (d.f === "date") p.date = isDate(v) ? v : "";
      else if (d.f === "invoice" && INVOICE[v]) p.invoice = v;
      else if (d.f === "payment" && PAYMENT[v]) p.payment = v;
      else if (d.f === "shared" && SHARED[v]) p.shared = v;
      else if (d.f === "name") p.name = v.trim().slice(0, 40) || p.name;
      else if (d.f === "terms") p.terms = v.trim().slice(0, 20);
      else if (d.f === "notes") p.notes = v.trim().slice(0, 200);
      return save();
    }
    if (d.c) {
      const info = cInfo(d.c);
      if (d.f === "budget") info.budget = BUDGET.includes(t.value) ? t.value : "";
      if (d.f === "sold") info.sold = SOLD.includes(t.value) ? t.value : "";
      if (d.f === "termsDays") {
        if (t.value.trim() === "") delete info.termsDays;
        else info.termsDays = Math.min(365, Math.max(0, Math.round(Number(t.value) || 0)));
      }
      return save();
    }
    if (t.id === "target") {
      fin.yearTarget = Math.max(0, Math.round(Number(t.value) || 0));
      return save();
    }
    if (t.id === "importFin" && t.files[0]) {
      importFin(t.files[0]);
      t.value = "";
    }
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.filter) return (ui.filter = d.filter), render();
    if (d.addPay) {
      const n = fin.payments.filter((p) => p.clientId === d.addPay).length + 1;
      fin.payments.push({ id: newId(), clientId: d.addPay, name: `תשלום ${n}`, date: todayIso(), amount: 0, invoice: "לפני שליחה", payment: "לפני פעילות", shared: "לא עבר", terms: "", notes: "" });
      ui.open.add(d.addPay);
      return save();
    }
    if (d.split) {
      const c = clients.find((x) => x.id === d.split);
      if (!c || !c.totalAmount) return;
      const start = (c.startDate || todayIso()).slice(0, 7);
      const base = Math.round(c.totalAmount / 3);
      [0, 1, 2].forEach((i) =>
        fin.payments.push({ id: newId(), clientId: c.id, name: `תשלום ${i + 1}`, date: addMonths(monthEnd(start), i), amount: i === 2 ? c.totalAmount - base * 2 : base, invoice: "לפני שליחה", payment: "לפני פעילות", shared: "לא עבר", terms: "", notes: "" }),
      );
      ui.open.add(c.id);
      return save();
    }
    if (d.delPay) {
      if (!confirm("למחוק את שורת התשלום?")) return;
      fin.payments = fin.payments.filter((p) => p.id !== d.delPay);
      return save();
    }
    if (b.id === "exportFin") return exportFin();
    if (b.id === "resetFin") {
      if (!confirm("להחזיר את הנתונים הפיננסיים לדמה? כל שורות התשלום בדפדפן הזה יוחלפו. מומלץ לייצא קודם.")) return;
      fin = demoFinance(clients);
      return save();
    }
  });
  window.addEventListener("storage", (e) => {
    if (e.key === CLIENTS_KEY) clients = loadClients();
    if (e.key === FIN_KEY) fin = loadFin(clients);
    if ([CLIENTS_KEY, FIN_KEY, "tachles-gate-v1"].includes(e.key)) render();
  });
  window.addEventListener("tachles-gate-change", render);

  // ---------------------------------------------------------------- start
  clients = loadClients();
  fin = loadFin(clients);
  render();
})();
