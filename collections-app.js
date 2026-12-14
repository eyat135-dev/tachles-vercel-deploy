/*
 * תכל'ס — Collections module (static version of the collections part of
 * /w/tachles/m/finance in Meta-OS).
 *
 * - Billing lines: one per client per month, moving through 5 stages
 *   (before invoice → awaiting payment → paid → moved to shared account → receipt).
 * - "שוטף + X" payment terms at CLIENT level → expected payment date per line.
 * - Reconciliation (read-only): client file amounts ↔ billing lines ↔ Gantt sessions.
 * Clients/sessions come from the shared store (read-only here). Collections data has
 * its own key and its own backup file. No network calls, no keys.
 */
(function () {
  "use strict";

  const CLIENTS_KEY = "tachles-clients-static-v1"; // shared (Clients / Gantt / Dashboard / Ops)
  const COL_KEY = "tachles-collections-static-v1";
  const { demoClients, newId } = window.TachlesDemo;

  const STAGES = [
    ["not-invoiced", "לפני חשבונית"],
    ["invoiced", "ממתין לתשלום"],
    ["paid", "שולם"],
    ["shared", "עבר למשותף"],
    ["receipt", "יצאה קבלה"],
  ];
  const STAGE_LABEL = Object.fromEntries(STAGES);
  const OPEN = (s) => s === "not-invoiced" || s === "invoiced";
  const RECEIVED = (s) => s === "paid" || s === "shared" || s === "receipt";

  // ---------------------------------------------------------------- helpers
  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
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
  const monthEnd = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const MN = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
  const monthLabel = (ym) => (ym ? `${MN[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}` : "—");
  const dm = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}` : "");
  const ils = (v) => (v == null || !isFinite(v) ? "—" : `${v < 0 ? "-" : ""}₪${Math.abs(Math.round(v)).toLocaleString("en-US")}`);
  const $ = (s) => document.querySelector(s);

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
  /** "שוטף +60" in the client file's free-text terms → 60 (used until terms are set here). */
  const termsFromText = (txt) => {
    const m = /שוטף\s*\+\s*(\d{1,3})/.exec(txt || "");
    return m ? Number(m[1]) : undefined;
  };
  /** Price per session from the client file (deal amount ÷ ordered sessions). */
  const perSession = (c) => (c.totalAmount && c.totalSessions ? c.totalAmount / c.totalSessions : 0);

  /** One line per client per month that has (non-cancelled) sessions. Existing lines are kept as they are. */
  function linesFromGantt(clients, existing) {
    const have = new Set(existing.map((l) => `${l.clientId}|${l.month}`));
    const out = [];
    for (const c of clients) {
      const byMonth = new Map();
      c.sessions.filter((s) => s.status !== "cancelled" && s.date).forEach((s) => byMonth.set(s.date.slice(0, 7), (byMonth.get(s.date.slice(0, 7)) || 0) + 1));
      for (const [month, n] of byMonth) {
        if (have.has(`${c.id}|${month}`)) continue;
        out.push({ id: newId(), clientId: c.id, month, sessions: n, amount: Math.round(perSession(c) * n), stage: "not-invoiced", invoiceNo: "", note: "" });
      }
    }
    return out;
  }

  /** Demo: lines from the demo clients' sessions; past months moved along the pipeline. */
  function demoCollections(clients) {
    const thisMonth = todayIso().slice(0, 7);
    const lines = linesFromGantt(clients, []).map((l) => {
      const c = clients.find((x) => x.id === l.clientId);
      let stage = "not-invoiced";
      if (l.month < thisMonth) stage = c && c.payment === "paid" ? "receipt" : c && c.payment === "partial" ? "paid" : "invoiced";
      return Object.assign(l, { stage, invoiceNo: stage === "not-invoiced" ? "" : `דמו-${l.month.replace("-", "")}` });
    });
    const terms = {};
    clients.forEach((c) => {
      const t = termsFromText(c.paymentTerms);
      if (t !== undefined) terms[c.id] = t;
    });
    return { terms, lines };
  }

  function loadCol(clients) {
    const d = readJson(COL_KEY);
    if (d && Array.isArray(d.lines) && d.terms && typeof d.terms === "object") return d;
    const seed = demoCollections(clients);
    if (d && d.terms && typeof d.terms === "object") Object.assign(seed.terms, d.terms); // terms set in Settings before any lines
    writeJson(COL_KEY, seed);
    return seed;
  }

  let clients = [];
  let col = null;
  let saveOk = true;
  const saveCol = () => {
    saveOk = writeJson(COL_KEY, col);
    render();
  };

  // ---------------------------------------------------------------- model
  const clientName = (id) => {
    const c = clients.find((x) => x.id === id);
    return c ? c.name : "(לקוח שנמחק)";
  };
  /** Terms set here win; otherwise read "שוטף +X" from the client file. */
  const termsOf = (id) => {
    if (col.terms[id] !== undefined && col.terms[id] !== null && col.terms[id] !== "") return Number(col.terms[id]);
    const c = clients.find((x) => x.id === id);
    return c ? termsFromText(c.paymentTerms) : undefined;
  };
  const expectedDate = (l) => {
    const t = termsOf(l.clientId);
    return t === undefined ? undefined : addDays(monthEnd(l.month), t);
  };

  function model() {
    const today = todayIso();
    const lines = col.lines.map((l) => Object.assign({}, l, { expected: expectedDate(l), name: clientName(l.clientId) }));
    const sum = (f) => lines.filter(f).reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const open = lines.filter((l) => OPEN(l.stage));
    const overdue = open.filter((l) => l.expected && l.expected < today);
    const clientIds = [...new Set(lines.map((l) => l.clientId))];
    const noTerms = clientIds.filter((id) => termsOf(id) === undefined && lines.some((l) => l.clientId === id && OPEN(l.stage)));

    const byClient = clientIds
      .map((id) => {
        const ls = lines.filter((l) => l.clientId === id).sort((a, b) => a.month.localeCompare(b.month));
        const openLs = ls.filter((l) => OPEN(l.stage));
        return {
          id,
          name: clientName(id),
          terms: termsOf(id),
          termsSetHere: col.terms[id] !== undefined && col.terms[id] !== "",
          open: openLs.reduce((a, l) => a + (Number(l.amount) || 0), 0),
          next: openLs.map((l) => l.expected).filter(Boolean).sort()[0],
          lines: ls,
        };
      })
      .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, "he"));

    // expected cash-in by month (open lines with an expected date)
    const cashIn = new Map();
    open.forEach((l) => l.expected && cashIn.set(l.expected.slice(0, 7), (cashIn.get(l.expected.slice(0, 7)) || 0) + (Number(l.amount) || 0)));

    // reconciliation: client file ↔ billing lines ↔ Gantt sessions (read-only)
    const reco = [];
    for (const c of clients) {
      const ls = lines.filter((l) => l.clientId === c.id);
      const billed = ls.reduce((a, l) => a + (Number(l.amount) || 0), 0);
      const paid = ls.filter((l) => RECEIVED(l.stage)).reduce((a, l) => a + (Number(l.amount) || 0), 0);
      const sessions = c.sessions.filter((s) => s.status !== "cancelled").length;
      const gaps = [];
      if (sessions && !ls.length) gaps.push("יש מפגשים בגאנט ואין שורות חיוב");
      if (c.totalAmount && Math.abs(c.totalAmount - billed) > 1 && ls.length) gaps.push(`סכום העסקה בתיק הלקוח ${ils(c.totalAmount)} מול שורות חיוב ${ils(billed)}`);
      if (c.paidAmount != null && Math.abs((c.paidAmount || 0) - paid) > 1 && ls.length) gaps.push(`"שולם" בתיק הלקוח ${ils(c.paidAmount)} מול התקבל בגבייה ${ils(paid)}`);
      if (c.payment === "paid" && ls.some((l) => OPEN(l.stage))) gaps.push('בתיק הלקוח "שולם במלואו" אבל יש שורות פתוחות');
      if (!c.totalAmount && ls.length) gaps.push("אין סכום עסקה בתיק הלקוח");
      if (gaps.length) reco.push({ id: c.id, name: c.name, gaps });
    }
    lines.filter((l) => !clients.some((c) => c.id === l.clientId)).length && reco.push({ id: "", name: "(שורות של לקוח שנמחק)", gaps: ["יש שורות חיוב ללקוח שכבר לא קיים בתיקי הלקוחות"] });

    const failures = [];
    if (overdue.length) failures.push(`${overdue.length} חיובים עברו את מועד התשלום הצפוי (${ils(overdue.reduce((a, l) => a + (Number(l.amount) || 0), 0))})`);
    if (noTerms.length) failures.push(`אי אפשר לחזות מועד תשלום — חסר "שוטף + X" ל-${noTerms.length} לקוחות`);
    const notInvoicedPast = lines.filter((l) => l.stage === "not-invoiced" && l.month < today.slice(0, 7));
    if (notInvoicedPast.length) failures.push(`${notInvoicedPast.length} חודשים שעברו בלי חשבונית (${ils(notInvoicedPast.reduce((a, l) => a + (Number(l.amount) || 0), 0))})`);

    return {
      today,
      lines,
      billed: sum(() => true),
      invoiced: sum((l) => l.stage !== "not-invoiced"),
      received: sum((l) => RECEIVED(l.stage)),
      openSum: sum((l) => OPEN(l.stage)),
      overdue,
      noTerms,
      byClient,
      cashIn,
      reco,
      failures,
    };
  }

  // ---------------------------------------------------------------- UI
  const ui = { openFolds: new Set(["clients"]), openClients: new Set(), adding: null };

  function stat(label, value, tone, sub) {
    const color = tone === "bad" ? "var(--red)" : tone === "warn" ? "var(--amber)" : tone === "good" ? "var(--green)" : "inherit";
    return `<div class="panel"><div class="small muted">${label}</div><div class="num" style="font-size:24px;font-weight:700;color:${color}">${value}</div>${sub ? `<div class="small muted">${sub}</div>` : ""}</div>`;
  }
  function fold(id, title, count, tone, body) {
    const badge = tone === "bad" ? "background:#fef2f2;color:#b91c1c" : tone === "warn" ? "background:#fffbeb;color:#92400e" : "background:var(--slate-soft);color:var(--slate)";
    return `<details class="card op-fold" data-fold="${id}" ${ui.openFolds.has(id) ? "open" : ""}>
      <summary><span class="op-ft">${title}</span>${count != null ? `<span class="chip num" style="${badge}">${count}</span>` : ""}<span class="op-caret">▼</span></summary>
      <div class="op-body">${body}</div></details>`;
  }

  function pipelineHtml(m) {
    const months = [...new Set(m.lines.map((l) => l.month))].sort();
    if (!months.length) return `<p class="muted small" style="margin:0">אין שורות חיוב.</p>`;
    const thisMonth = m.today.slice(0, 7);
    const cell = (mo, st) => {
      const v = m.lines.filter((l) => l.month === mo && l.stage === st).reduce((a, l) => a + (Number(l.amount) || 0), 0);
      return `<td class="num cl-n">${v ? ils(v) : "—"}</td>`;
    };
    return `<div class="g-scroll"><table class="g-table" style="min-width:680px"><thead><tr><th>חודש</th>${STAGES.map(([, l]) => `<th class="cl-n">${l}</th>`).join("")}<th class="cl-n">סה״כ</th></tr></thead>
      <tbody>${months
        .map(
          (mo) => `<tr class="${mo === thisMonth ? "g-today" : ""}"><td style="font-weight:500">${monthLabel(mo)}</td>${STAGES.map(([k]) => cell(mo, k)).join("")}
          <td class="num cl-n" style="font-weight:600">${ils(m.lines.filter((l) => l.month === mo).reduce((a, l) => a + (Number(l.amount) || 0), 0))}</td></tr>`,
        )
        .join("")}</tbody></table></div>`;
  }

  function clientsHtml(m) {
    if (!m.byClient.length) return `<p class="muted small" style="margin:0">אין שורות חיוב. אפשר ליצור אותן מהגאנט בכפתור למעלה.</p>`;
    return `<div class="op-grid">${m.byClient
      .map((c) => {
        const open = ui.openClients.has(c.id);
        return `<details class="op-loop" data-client="${esc(c.id)}" ${open ? "open" : ""}>
          <summary><span class="flex1" style="font-weight:500">${esc(c.name)}</span>
            ${c.terms === undefined ? (c.open > 0 ? `<span class="chip c-amber">חסר שוטף</span>` : "") : `<span class="chip c-slate">שוטף + ${c.terms}</span>`}
            <span class="num" style="font-weight:600">${ils(c.open)}</span>
            ${c.next ? `<span class="small num" style="color:${c.next < m.today ? "var(--red)" : "var(--muted)"}">צפי ${dm(c.next)}</span>` : ""}</summary>
          <div class="op-loop-body">
            <label class="cl-terms">שוטף + <input class="field num" type="number" min="0" max="365" data-terms="${esc(c.id)}" value="${c.termsSetHere ? esc(col.terms[c.id]) : ""}" placeholder="${c.terms !== undefined && !c.termsSetHere ? esc(c.terms) : "ימים"}"> ימים
              ${c.terms !== undefined && !c.termsSetHere ? `<span class="small muted">(נלקח מתיק הלקוח)</span>` : ""}</label>
            <div class="g-scroll"><table class="g-table cl-lines"><thead><tr><th>חודש</th><th>שלב</th><th class="cl-n">סכום ₪</th><th>חשבונית</th><th>צפי</th><th></th></tr></thead><tbody>
            ${c.lines
              .map(
                (l) => `<tr><td class="nowrap">${monthLabel(l.month)}${l.sessions ? ` <span class="small muted">(${l.sessions} מפ׳)</span>` : ""}</td>
                <td><select class="field" data-stage="${esc(l.id)}">${STAGES.map(([k, lab]) => `<option value="${k}" ${k === l.stage ? "selected" : ""}>${lab}</option>`).join("")}</select></td>
                <td><input class="field num cl-amt" type="number" min="0" data-amount="${esc(l.id)}" value="${esc(l.amount)}"></td>
                <td><input class="field cl-inv" data-invoice="${esc(l.id)}" value="${esc(l.invoiceNo || "")}" placeholder="מס׳"></td>
                <td class="num nowrap small" style="color:${l.expected && OPEN(l.stage) && l.expected < m.today ? "var(--red)" : "var(--muted)"}">${l.expected ? dm(l.expected) : "—"}</td>
                <td><button class="g-mini danger" data-del-line="${esc(l.id)}" aria-label="מחיקת שורה">✕</button></td></tr>`,
              )
              .join("")}</tbody></table></div>
            <div class="btns"><button class="g-mini" data-add-line="${esc(c.id)}">+ שורת חיוב</button></div>
            ${ui.adding === c.id ? addLineForm(c.id) : ""}
          </div></details>`;
      })
      .join("")}</div>`;
  }

  function addLineForm(clientId) {
    return `<form id="lineForm" data-client="${esc(clientId)}" class="panel" style="margin-top:8px">
      <div class="grid2">
        <label class="f"><span>חודש *</span><input class="field" type="month" name="month" required value="${todayIso().slice(0, 7)}"></label>
        <label class="f"><span>סכום ₪ *</span><input class="field" type="number" min="0" name="amount" required></label>
        <label class="f"><span>שלב</span><select class="field" name="stage">${STAGES.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
        <label class="f"><span>מס׳ חשבונית</span><input class="field" name="invoiceNo" maxlength="40"></label>
      </div>
      <div class="btns"><button type="submit" class="primary">הוספה</button><button type="button" data-cancel-line>ביטול</button></div></form>`;
  }

  function cashHtml(m) {
    const months = [...m.cashIn.keys()].sort();
    if (!months.length) return `<p class="muted small" style="margin:0">אין צפי — אין שורות פתוחות עם "שוטף + X".</p>`;
    const max = Math.max(...m.cashIn.values());
    return `<ul class="cl-bars">${months
      .map((mo) => {
        const v = m.cashIn.get(mo);
        return `<li><span class="cl-bl">${monthLabel(mo)}</span><span class="cl-bt"><span class="cl-bf ${mo < m.today.slice(0, 7) ? "cl-bf-late" : ""}" style="width:${Math.max(3, Math.round((v / max) * 100))}%"></span></span><span class="num cl-bv">${ils(v)}</span></li>`;
      })
      .join("")}</ul><p class="small muted" style="margin:6px 0 0">צפי = סוף חודש החיוב + "שוטף" של הלקוח. אדום = חודש שכבר עבר (באיחור).</p>`;
  }

  function recoHtml(m) {
    if (!m.reco.length) return `<p class="muted small" style="margin:0">אין פערים ✓</p>`;
    return `<ul class="op-alerts" style="border:0">${m.reco
      .map((r) => `<li><span class="op-sev" style="background:#f59e0b"></span><div class="flex1"><div style="font-weight:500">${esc(r.name)}</div><ul class="tw-miss">${r.gaps.map((g) => `<li>${esc(g)}</li>`).join("")}</ul></div></li>`)
      .join("")}</ul><p class="small muted" style="margin:6px 0 0">קריאה בלבד: משווה בין תיק הלקוח (סכום עסקה ו"שולם"), שורות הגבייה והמפגשים בגאנט. מתקנים בעמוד המתאים.</p>`;
  }

  function render() {
    const prof = window.TachlesGate && window.TachlesGate.session && window.TachlesGate.session();
    const restricted = prof && (prof.profile === "instructor" || prof.profile === "viewer");
    $("#restricted").hidden = !restricted;
    $("#content").hidden = !!restricted;
    if (restricted) return;

    const m = model();
    $("#saveErr").hidden = saveOk;
    $("#stats").innerHTML =
      stat("לחיוב (כל השורות)", ils(m.billed), undefined, `${ils(m.invoiced)} הוצאה חשבונית`) +
      stat("התקבל", ils(m.received), "good") +
      stat("פתוח לגבייה", ils(m.openSum), m.overdue.length ? "bad" : undefined, `${m.overdue.length} באיחור מול שוטף`) +
      stat('לקוחות בלי "שוטף"', m.noTerms.length, m.noTerms.length ? "warn" : "good", "התראה אחת ללקוח");

    $("#failures").innerHTML = m.failures.length
      ? `<div class="panel" style="border-color:#fca5a5;background:#fef2f2"><h4 style="color:#991b1b">נקודות כשל</h4><ul style="margin:0;padding-inline-start:18px;font-size:14px;color:#7f1d1d">${m.failures
          .map((f) => `<li>${esc(f)}</li>`)
          .join("")}</ul></div>`
      : "";

    $("#folds").innerHTML =
      fold("clients", "לקוחות — יתרה פתוחה וצפי תשלום", m.byClient.length, m.overdue.length ? "bad" : undefined, clientsHtml(m)) +
      fold("pipeline", "צינור גבייה לפי חודש", null, undefined, pipelineHtml(m)) +
      fold("cash", "צפי כניסות לפי חודש", null, undefined, cashHtml(m)) +
      fold("reco", "התאמות: תיק לקוח ↔ גבייה ↔ גאנט", m.reco.length, m.reco.length ? "warn" : undefined, recoHtml(m));
  }

  // ---------------------------------------------------------------- backup
  function exportCol() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(col, null, 2)], { type: "application/json" }));
    a.download = `tachles-collections_${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importCol(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(String(r.result));
        const ok = d && typeof d.terms === "object" && Array.isArray(d.lines) && d.lines.every((l) => l && typeof l.clientId === "string" && /^\d{4}-\d{2}$/.test(l.month) && STAGE_LABEL[l.stage]);
        if (!ok) throw new Error("format");
        if (!confirm(`לייבא ${d.lines.length} שורות חיוב? נתוני הגבייה הנוכחיים בדפדפן הזה יוחלפו.`)) return;
        col = d;
        saveCol();
      } catch (e) {
        alert("הקובץ לא תקין — צריך קובץ שיוצא מעמוד הגבייה (ייצוא גבייה).");
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- events
  const findLine = (id) => col.lines.find((l) => l.id === id);
  document.addEventListener(
    "toggle",
    (e) => {
      const t = e.target;
      if (!t.matches) return;
      if (t.matches("details[data-fold]")) t.open ? ui.openFolds.add(t.dataset.fold) : ui.openFolds.delete(t.dataset.fold);
      if (t.matches("details[data-client]")) t.open ? ui.openClients.add(t.dataset.client) : ui.openClients.delete(t.dataset.client);
    },
    true,
  );
  document.addEventListener("change", (e) => {
    const t = e.target;
    const d = t.dataset || {};
    if (d.stage) return (findLine(d.stage).stage = t.value), saveCol();
    if (d.amount) return (findLine(d.amount).amount = Math.max(0, Number(t.value) || 0)), saveCol();
    if (d.invoice) return (findLine(d.invoice).invoiceNo = t.value.trim().slice(0, 40)), saveCol();
    if (d.terms) {
      const v = t.value.trim();
      if (v === "") delete col.terms[d.terms];
      else col.terms[d.terms] = Math.min(365, Math.max(0, Math.round(Number(v) || 0)));
      return saveCol();
    }
    if (t.id === "importCol" && t.files[0]) {
      importCol(t.files[0]);
      t.value = "";
    }
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.delLine) {
      if (!confirm("למחוק את שורת החיוב?")) return;
      col.lines = col.lines.filter((l) => l.id !== d.delLine);
      return saveCol();
    }
    if (d.addLine) return (ui.adding = d.addLine), ui.openClients.add(d.addLine), render();
    if (d.cancelLine !== undefined) return (ui.adding = null), render();
    if (b.id === "fromGantt") {
      const added = linesFromGantt(clients, col.lines);
      if (!added.length) return alert("אין חודשים חדשים — לכל לקוח כבר יש שורה לכל חודש עם מפגשים.");
      if (!confirm(`ליצור ${added.length} שורות חיוב חדשות מהגאנט (מחיר למפגש = סכום העסקה ÷ מספר המפגשים)? שורות קיימות לא ישתנו.`)) return;
      col.lines = col.lines.concat(added);
      ui.openFolds.add("clients");
      return saveCol();
    }
    if (b.id === "exportCol") return exportCol();
    if (b.id === "resetCol") {
      if (!confirm("להחזיר את נתוני הגבייה לדמה? כל שורות החיוב ותנאי התשלום בדפדפן הזה יוחלפו. מומלץ לייצא קודם.")) return;
      col = demoCollections(clients);
      return saveCol();
    }
  });
  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (f.id !== "lineForm") return;
    e.preventDefault();
    if (!/^\d{4}-\d{2}$/.test(f.elements.month.value)) return;
    col.lines.push({
      id: newId(),
      clientId: f.dataset.client,
      month: f.elements.month.value,
      amount: Math.max(0, Number(f.elements.amount.value) || 0),
      stage: f.elements.stage.value,
      invoiceNo: f.elements.invoiceNo.value.trim().slice(0, 40),
      note: "",
    });
    ui.adding = null;
    saveCol();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === CLIENTS_KEY) clients = loadClients();
    if (e.key === COL_KEY) col = loadCol(clients);
    if (e.key === CLIENTS_KEY || e.key === COL_KEY || e.key === "tachles-gate-v1") render();
  });
  window.addEventListener("tachles-gate-change", () => {
    render();
  });

  // ---------------------------------------------------------------- start
  clients = loadClients();
  col = loadCol(clients);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render);
  else render();
})();
