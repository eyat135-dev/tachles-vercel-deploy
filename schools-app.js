/*
 * תכל'ס — Schools sector page (static version of /w/tachles/s/schools in Meta-OS).
 *
 * - Stat cards: contracted vs. yearly target, received, sessions done vs. ordered,
 *   open lead pipeline, sessions this month + average instructor feedback.
 * - Upcoming sessions, sector alerts, active clients (done/ordered, funding).
 * - Leads: editable list (own key, own backup). The yearly target is editable too.
 * Clients/sessions/feedback/collections are read here, never changed.
 * No network calls, no keys.
 */
(function () {
  "use strict";

  const CLIENTS_KEY = "tachles-clients-static-v1";
  const OPS_KEY = "tachles-ops-static-v1";
  const COL_KEY = "tachles-collections-static-v1";
  const SCH_KEY = "tachles-schools-static-v1";
  const { demoClients, newId } = window.TachlesDemo;

  const LEAD_STATUS = { new: "חדש", contacted: "נוצר קשר", meeting: "פגישה", quote_sent: "נשלחה הצעה", negotiation: 'מו"מ', won: "נסגר ✓", lost: "לא נסגר", not_relevant: "לא רלוונטי" };
  const OPEN = ["new", "contacted", "meeting", "quote_sent", "negotiation"];
  const SOURCE = { website: "אתר", referral: "המלצה", ambassador: "שגריר/מנחה", outbound: "פנייה יזומה", tender: "מכרז", whatsapp: "וואטסאפ", other: "אחר" };
  const ACTIVITY = { active: "פעיל", "not-started": "טרם התחיל", paused: "בהקפאה", ended: "הסתיים" };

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
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const DOW = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
  const dm = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}` : "");
  const dayLabel = (iso) => `${DOW[new Date(iso + "T00:00:00Z").getUTCDay()]} ${dm(iso)}`;
  const ils = (v) => `${v < 0 ? "-" : ""}₪${Math.abs(Math.round(v || 0)).toLocaleString("en-US")}`;
  const pct = (v) => `${Math.round((v || 0) * 100)}%`;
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
  /** Funding from the client file's payment text (גפ"ן / תל"ן / both / direct). */
  function funding(c) {
    const t = (c.paymentTerms || "").replace(/["״׳']/g, "");
    const g = /גפן/.test(t);
    const tl = /תלן/.test(t);
    return g && tl ? "משולב" : g ? 'גפ"ן' : tl ? 'תל"ן' : "ישיר";
  }

  // ---------------------------------------------------------------- data
  function loadClients() {
    const d = readJson(CLIENTS_KEY);
    if (Array.isArray(d)) return d;
    const seed = demoClients();
    writeJson(CLIENTS_KEY, seed);
    return seed;
  }
  function demoSchools() {
    const t = todayIso();
    const L = (displayName, source, status, estimatedValue, nextActionAt, note) => ({ id: newId(), displayName, source, status, estimatedValue, nextActionAt, note });
    return {
      yearTarget: 120000,
      leads: [
        L("תיכון הגפן (דמה)", "referral", "meeting", 14000, addDays(t, 3), "פגישה עם הרכזת לגבי שכבת י׳ (דמה)"),
        L("חטיבת אלון (דמה)", "website", "new", 9000, addDays(t, -2), "השאירו פרטים באתר (דמה)"),
        L("רשת חינוך צפון (דמה)", "tender", "quote_sent", 38000, addDays(t, 7), "מכרז ל-6 בתי ספר (דמה)"),
        L("יסודי הרימון (דמה)", "ambassador", "negotiation", 7200, addDays(t, 1), "הובא ע״י מנחה (דמה)"),
        L("אולפנת נווה (דמה)", "outbound", "lost", 8000, "", "תקציב הועבר לשנה הבאה (דמה)"),
        L("תיכון הים (דמה)", "referral", "won", 12000, "", "נסגר — להעביר ללקוחות (דמה)"),
      ],
    };
  }
  function loadSchools() {
    const d = readJson(SCH_KEY);
    if (d && Array.isArray(d.leads)) return d;
    const seed = demoSchools();
    writeJson(SCH_KEY, seed);
    return seed;
  }

  let clients = [];
  let sch = null;
  let saveOk = true;
  const ui = { addLead: false, showClosed: false };
  const save = () => {
    saveOk = writeJson(SCH_KEY, sch);
    render();
  };

  // ---------------------------------------------------------------- model
  function model() {
    const today = todayIso();
    const month = today.slice(0, 7);
    const all = clients.flatMap((c) => c.sessions.map((s) => Object.assign({ client: c }, s)));
    const live = all.filter((s) => s.status !== "cancelled");

    const contracted = clients.reduce((a, c) => a + (Number(c.totalAmount) || 0), 0);
    const col = readJson(COL_KEY);
    const receivedFromCol = col && Array.isArray(col.lines) ? col.lines.filter((l) => ["paid", "shared", "receipt"].includes(l.stage)).reduce((a, l) => a + (Number(l.amount) || 0), 0) : null;
    const received = receivedFromCol != null ? receivedFromCol : clients.reduce((a, c) => a + (Number(c.paidAmount) || 0), 0);

    const ordered = clients.reduce((a, c) => a + (Number(c.totalSessions) || 0), 0);
    const done = live.filter((s) => s.status === "done").length;
    const thisMonth = live.filter((s) => s.date && s.date.slice(0, 7) === month).length;

    const ops = readJson(OPS_KEY);
    const fb = ops && Array.isArray(ops.inbox) ? ops.inbox.filter((x) => x.kind === "feedback" && x.rating) : [];
    const avgFb = fb.length ? fb.reduce((a, x) => a + x.rating, 0) / fb.length : 0;

    const openLeads = sch.leads.filter((l) => OPEN.includes(l.status));
    const pipeline = openLeads.reduce((a, l) => a + (Number(l.estimatedValue) || 0), 0);
    const won = sch.leads.filter((l) => l.status === "won").length;
    const closed = sch.leads.filter((l) => ["won", "lost", "not_relevant"].includes(l.status)).length;

    const upcoming = live
      .filter((s) => s.status === "planned" && s.date >= today)
      .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))
      .slice(0, 12);

    const alerts = [];
    const in14 = addDays(today, 14);
    for (const s of live) {
      const where = `${s.client.name} · ${dm(s.date)}`;
      if (s.status === "planned" && s.date >= today && s.date <= in14 && !(s.client.instructors || []).length) alerts.push({ sev: "critical", title: "אין מנחה משובץ", detail: where, link: "./clients.html" });
      if (s.status === "planned" && s.date < today && daysBetween(s.date, today) > 3) alerts.push({ sev: "medium", title: "מפגש שעבר ולא סומן", detail: where, link: "./gantt.html" });
    }
    for (const c of clients) {
      const n = c.sessions.filter((s) => s.status !== "cancelled").length;
      if (c.totalSessions && n < c.totalSessions && c.activity !== "ended") alerts.push({ sev: "high", title: `חסרים ${c.totalSessions - n} מפגשים בגאנט`, detail: `${c.name} · הוזמנו ${c.totalSessions}, משובצים ${n}`, link: "./gantt.html" });
      if (c.activity === "paused" && c.sessions.some((s) => s.status === "planned" && s.date >= today)) alerts.push({ sev: "high", title: "לקוח בהקפאה עם מפגשים מתוכננים", detail: c.name, link: "./clients.html" });
    }
    for (const l of openLeads) {
      if (l.nextActionAt && l.nextActionAt < today) alerts.push({ sev: "high", title: "ליד — פעולה הבאה באיחור", detail: `${l.displayName} · היה עד ${dm(l.nextActionAt)}` });
      if (!l.nextActionAt) alerts.push({ sev: "medium", title: "ליד בלי פעולה הבאה", detail: l.displayName });
    }
    for (const l of sch.leads.filter((x) => x.status === "won" && !clients.some((c) => c.name === x.displayName)))
      alerts.push({ sev: "medium", title: "ליד שנסגר ועוד לא נפתח לו תיק לקוח", detail: l.displayName, link: "./clients.html" });
    const order = { critical: 0, high: 1, medium: 2 };
    alerts.sort((a, b) => order[a.sev] - order[b.sev]);

    return { today, contracted, received, receivedFromCol: receivedFromCol != null, ordered, done, thisMonth, avgFb, fbCount: fb.length, openLeads, pipeline, winRate: closed ? won / closed : 0, upcoming, alerts };
  }

  // ---------------------------------------------------------------- UI
  function tile(label, value, sub, progress, tone) {
    const bar = progress != null ? `<div class="sc-bar"><span style="width:${Math.min(100, Math.round(progress * 100))}%;background:${tone || "#0f766e"}"></span></div>` : "";
    return `<div class="panel"><div class="small muted">${label}</div><div class="num" style="font-size:22px;font-weight:700">${value}</div>${bar}${sub ? `<div class="small muted">${sub}</div>` : ""}</div>`;
  }
  function panel(title, note, body) {
    return `<section class="card sc-panel"><h3>${title}${note != null ? ` <span class="small muted" style="font-weight:400">${note}</span>` : ""}</h3>${body}</section>`;
  }
  const SEV = { critical: "#dc2626", high: "#f97316", medium: "#fcd34d" };

  function upcomingHtml(m) {
    if (!m.upcoming.length) return `<p class="small muted" style="margin:0">אין מפגשים מתוכננים.</p>`;
    return `<ul class="op-inbox">${m.upcoming
      .map(
        (s) => `<li><span class="num nowrap" style="min-width:64px">${dayLabel(s.date)}</span><div class="flex1"><div style="font-weight:500">${esc(s.client.name)}${s.number ? ` · מפגש ${esc(s.number)}` : ""}</div>
        <div class="small muted">${esc([s.time, s.topic, (s.client.instructors || []).join(", ") || "⚠️ אין מנחה"].filter(Boolean).join(" · "))}</div></div></li>`,
      )
      .join("")}</ul><p class="small muted" style="margin:8px 0 0"><a href="./gantt.html">לגאנט המלא ←</a></p>`;
  }

  function alertsHtml(m) {
    if (!m.alerts.length) return `<p class="small muted" style="margin:0">אין התראות ✓</p>`;
    return `<ul class="op-alerts" style="border:0">${m.alerts
      .map(
        (a) => `<li><span class="op-sev" style="background:${SEV[a.sev]}"></span><div class="flex1"><div>${a.link ? `<a href="${a.link}">${esc(a.title)}</a>` : esc(a.title)}</div><div class="small muted">${esc(a.detail)}</div></div></li>`,
      )
      .join("")}</ul>`;
  }

  function clientsHtml() {
    const list = clients.filter((c) => c.activity !== "ended").sort((a, b) => a.name.localeCompare(b.name, "he"));
    if (!list.length) return `<p class="small muted" style="margin:0">אין לקוחות פעילים.</p>`;
    return `<ul class="op-inbox">${list
      .map((c) => {
        const done = c.sessions.filter((s) => s.status === "done").length;
        return `<li><span class="flex1" style="font-weight:500">${esc(c.name)}</span><span class="small muted">${esc(ACTIVITY[c.activity] || "")}</span>
          <span class="small"><span class="num">${done}/${esc(c.totalSessions || "?")}</span> מפגשים · ${funding(c)}</span></li>`;
      })
      .join("")}</ul><p class="small muted" style="margin:8px 0 0"><a href="./clients.html">לתיקי הלקוחות ←</a></p>`;
  }

  function leadsHtml() {
    const shown = sch.leads.filter((l) => ui.showClosed || OPEN.includes(l.status));
    const hidden = sch.leads.length - shown.length;
    const today = todayIso();
    const rows = shown
      .map(
        (l) => `<tr>
        <td><input class="field" style="padding:4px 6px;min-width:130px" data-lead="${esc(l.id)}" data-f="displayName" value="${esc(l.displayName)}" maxlength="80"></td>
        <td><select class="field" style="padding:4px 6px" data-lead="${esc(l.id)}" data-f="status">${Object.keys(LEAD_STATUS).map((k) => `<option value="${k}" ${k === l.status ? "selected" : ""}>${LEAD_STATUS[k]}</option>`).join("")}</select></td>
        <td><select class="field" style="padding:4px 6px" data-lead="${esc(l.id)}" data-f="source">${Object.keys(SOURCE).map((k) => `<option value="${k}" ${k === l.source ? "selected" : ""}>${SOURCE[k]}</option>`).join("")}</select></td>
        <td><input class="field num" style="padding:4px 6px;width:90px" type="number" min="0" data-lead="${esc(l.id)}" data-f="estimatedValue" value="${esc(l.estimatedValue || "")}"></td>
        <td><input class="field" style="padding:4px 6px;${OPEN.includes(l.status) && l.nextActionAt && l.nextActionAt < today ? "border-color:#f87171" : ""}" type="date" data-lead="${esc(l.id)}" data-f="nextActionAt" value="${esc(l.nextActionAt || "")}"></td>
        <td><input class="field" style="padding:4px 6px;min-width:150px" data-lead="${esc(l.id)}" data-f="note" value="${esc(l.note || "")}" maxlength="200"></td>
        <td><button class="g-mini danger" data-del-lead="${esc(l.id)}" aria-label="מחיקת ליד">✕</button></td></tr>`,
      )
      .join("");
    return `<div class="g-scroll"><table class="g-table" style="min-width:820px"><thead><tr><th>ליד</th><th>סטטוס</th><th>מקור</th><th>שווי ₪</th><th>פעולה הבאה</th><th>הערה</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="small muted">אין לידים פתוחים.</td></tr>'}</tbody></table></div>
      <div class="btns"><button class="g-mini" data-add-lead>+ ליד</button>${
        hidden || ui.showClosed ? `<button class="linkbtn" data-toggle-closed>${ui.showClosed ? "הסתרת סגורים" : `הצגת סגורים (${hidden})`}</button>` : ""
      }</div>
      ${ui.addLead ? leadForm() : ""}`;
  }
  function leadForm() {
    return `<form id="leadForm" class="panel" style="margin-top:8px"><div class="grid2">
      <label class="f"><span>שם בית הספר / הגוף *</span><input class="field" name="displayName" required maxlength="80"></label>
      <label class="f"><span>מקור</span><select class="field" name="source">${Object.keys(SOURCE).map((k) => `<option value="${k}">${SOURCE[k]}</option>`).join("")}</select></label>
      <label class="f"><span>שווי משוער ₪</span><input class="field" type="number" min="0" name="estimatedValue"></label>
      <label class="f"><span>פעולה הבאה</span><input class="field" type="date" name="nextActionAt" value="${addDays(todayIso(), 2)}"></label>
      <label class="f" style="grid-column:1/-1"><span>הערה</span><input class="field" name="note" maxlength="200"></label></div>
      <div class="btns"><button type="submit" class="primary">הוספה</button><button type="button" data-cancel-lead>ביטול</button></div></form>`;
  }

  function render() {
    const s = window.TachlesGate && window.TachlesGate.session && window.TachlesGate.session();
    const restricted = s && (s.profile === "instructor" || s.profile === "viewer");
    $("#restricted").hidden = !restricted;
    $("#content").hidden = !!restricted;
    if (restricted) return;

    const m = model();
    $("#saveErr").hidden = saveOk;
    const target = Number(sch.yearTarget) || 0;
    $("#stats").innerHTML =
      tile("חוזים חתומים", ils(m.contracted), target ? `יעד שנתי ${ils(target)} · ${pct(m.contracted / target)}` : "לא הוגדר יעד שנתי", target ? m.contracted / target : null) +
      tile("התקבל", ils(m.received), `${pct(m.contracted ? m.received / m.contracted : 0)} מהחוזים · ${m.receivedFromCol ? "לפי הגבייה" : "לפי תיקי הלקוחות"}`, m.contracted ? m.received / m.contracted : null, "#2563eb") +
      tile("מפגשים שבוצעו", `${m.done} / ${m.ordered}`, "מתוך המפגשים שהוזמנו", m.ordered ? m.done / m.ordered : null, "#7c3aed") +
      tile("צנרת לידים פתוחה", ils(m.pipeline), `${m.openLeads.length} לידים פתוחים · סגירה ${pct(m.winRate)}`) +
      tile("מפגשים החודש", String(m.thisMonth), m.fbCount ? `ממוצע משוב ${m.avgFb.toFixed(1)} / 5 (${m.fbCount})` : "אין משובים עדיין");

    $("#target").value = target || "";
    $("#grid").innerHTML =
      panel("פעילויות קרובות", `(${m.upcoming.length})`, upcomingHtml(m)) +
      panel("התראות בבתי הספר", `(${m.alerts.length})`, alertsHtml(m)) +
      panel("לקוחות פעילים", `(${clients.filter((c) => c.activity !== "ended").length})`, clientsHtml());
    $("#leads").innerHTML = panel("לידים", `(${m.openLeads.length} פתוחים)`, leadsHtml());
  }

  // ---------------------------------------------------------------- backup
  function exportSch() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(sch, null, 2)], { type: "application/json" }));
    a.download = `tachles-schools_${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importSch(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(String(r.result));
        if (!d || !Array.isArray(d.leads) || !d.leads.every((l) => l && typeof l.displayName === "string" && LEAD_STATUS[l.status])) throw new Error("format");
        if (!confirm(`לייבא ${d.leads.length} לידים ויעד שנתי? הנתונים הנוכחיים בדפדפן הזה יוחלפו.`)) return;
        sch = d;
        save();
      } catch (e) {
        alert("הקובץ לא תקין — צריך קובץ שיוצא מעמוד בתי הספר (ייצוא לידים).");
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- events
  document.addEventListener("change", (e) => {
    const t = e.target;
    const d = t.dataset || {};
    if (d.lead) {
      const l = sch.leads.find((x) => x.id === d.lead);
      if (!l) return;
      if (d.f === "estimatedValue") l.estimatedValue = Math.max(0, Number(t.value) || 0);
      else if (d.f === "status" && LEAD_STATUS[t.value]) l.status = t.value;
      else if (d.f === "source" && SOURCE[t.value]) l.source = t.value;
      else if (d.f === "nextActionAt") l.nextActionAt = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : "";
      else if (d.f === "displayName") l.displayName = t.value.trim().slice(0, 80) || l.displayName;
      else if (d.f === "note") l.note = t.value.trim().slice(0, 200);
      return save();
    }
    if (t.id === "target") {
      sch.yearTarget = Math.max(0, Math.round(Number(t.value) || 0));
      return save();
    }
    if (t.id === "importSch" && t.files[0]) {
      importSch(t.files[0]);
      t.value = "";
    }
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.addLead !== undefined) return (ui.addLead = true), render();
    if (d.cancelLead !== undefined) return (ui.addLead = false), render();
    if (d.toggleClosed !== undefined) return (ui.showClosed = !ui.showClosed), render();
    if (d.delLead) {
      if (!confirm("למחוק את הליד?")) return;
      sch.leads = sch.leads.filter((l) => l.id !== d.delLead);
      return save();
    }
    if (b.id === "exportSch") return exportSch();
    if (b.id === "resetSch") {
      if (!confirm("להחזיר את הלידים והיעד לדמה? מומלץ לייצא קודם.")) return;
      sch = demoSchools();
      return save();
    }
  });
  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (f.id !== "leadForm") return;
    e.preventDefault();
    const name = f.elements.displayName.value.trim();
    if (!name) return;
    sch.leads.push({
      id: newId(),
      displayName: name.slice(0, 80),
      source: f.elements.source.value,
      status: "new",
      estimatedValue: Math.max(0, Number(f.elements.estimatedValue.value) || 0),
      nextActionAt: /^\d{4}-\d{2}-\d{2}$/.test(f.elements.nextActionAt.value) ? f.elements.nextActionAt.value : "",
      note: f.elements.note.value.trim().slice(0, 200),
    });
    ui.addLead = false;
    save();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === CLIENTS_KEY) clients = loadClients();
    if (e.key === SCH_KEY) sch = loadSchools();
    if ([CLIENTS_KEY, SCH_KEY, OPS_KEY, COL_KEY, "tachles-gate-v1"].includes(e.key)) render();
  });
  window.addEventListener("tachles-gate-change", render);

  // ---------------------------------------------------------------- start
  clients = loadClients();
  sch = loadSchools();
  render();
})();
