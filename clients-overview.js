/*
 * תכל'ס — bottom of the Clients page: one general list of tasks & alerts.
 *
 * - No repeat of the client cards above (name, program, status, progress live in the cards
 *   and in the client file that opens on click).
 * - Every item has the same shape, ready for a future Trello link:
 *     { source, title, kind, date, owner, clientId, trelloList, trelloCardId: null }
 *   trelloList = "משימות מיידיות" (overdue / within 3 days / critical) or "משימות רוחב".
 *   Nothing is sent anywhere: there is no Trello connection, no network call, no key.
 * - window.TachlesClientItems(client) gives the same items for one client — used inside the
 *   client file (clients-app.js).
 * Read-only: reads clients, dashboard tasks and the ops store (instructor items, offers).
 */
(function () {
  "use strict";

  const CLIENTS_KEY = "tachles-clients-static-v1";
  const TASKS_KEY = "tachles-tasks-static-v1";
  const OPS_KEY = "tachles-ops-static-v1";
  const TRELLO = { now: "משימות מיידיות", wide: "משימות רוחב" };
  const SEV = { critical: "#dc2626", high: "#f97316", medium: "#fcd34d", info: "#94a3b8" };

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
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const dm = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}` : "");
  function readJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }
  /** Name without the "(דמה)" suffix, for matching task titles. */
  const core = (name) => (name || "").replace(/\s*\(.*?\)\s*/g, " ").trim();

  function item(o, today) {
    const urgent = o.sev === "critical" || (o.date && o.date <= addDays(today, 3));
    return Object.assign({ trelloCardId: null, trelloList: urgent ? TRELLO.now : TRELLO.wide, color: SEV[o.sev] || SEV.info, dateLabel: dm(o.date) }, o);
  }

  /** All open tasks & alerts. Items with clientId belong to a client; the rest are general. */
  function allItems() {
    const clients = readJson(CLIENTS_KEY);
    if (!Array.isArray(clients)) return { clients: [], items: [] };
    const tasksRaw = readJson(TASKS_KEY);
    const tasks = Array.isArray(tasksRaw) ? tasksRaw : [];
    const ops = readJson(OPS_KEY) || {};
    const inbox = Array.isArray(ops.inbox) ? ops.inbox : [];
    const offers = Array.isArray(ops.offers) ? ops.offers : [];
    const today = todayIso();
    const in14 = addDays(today, 14);
    const out = [];
    const byName = (name) => clients.find((c) => c.name === name);

    // tasks & meetings from "שבועיים קדימה" (matched to a client by name in the title)
    for (const t of tasks) {
      if (t.done) continue;
      const c = clients.find((x) => core(x.name) && core(t.title).includes(core(x.name)));
      const late = t.kind === "task" && t.date < today;
      out.push(item({ source: "task", kind: t.kind === "meeting" ? "פגישה" : late ? "משימה באיחור" : "משימה", title: t.title, date: t.date, owner: t.owner || "", clientId: c ? c.id : null, sev: late ? "high" : "medium" }, today));
    }
    // open items from instructors (ops inbox)
    for (const x of inbox) {
      if (x.status !== "open") continue;
      const c = x.clientId ? clients.find((k) => k.id === x.clientId) : byName(x.client);
      const kind = x.kind === "feedback" ? "משוב מנחה" : x.kind === "weekly" ? "סיכום שבועי ממנחה" : "בקשת מנחה";
      out.push(item({ source: "inbox", kind, title: `${x.instructor}: ${x.note || (x.issues || []).join(", ") || "ללא הערה"}`, date: x.date || (x.at || "").slice(0, 10), owner: "תפעול", clientId: c ? c.id : null, sev: x.rating && x.rating <= 2 ? "high" : "medium" }, today));
    }
    // new-session offers waiting for instructors / assignment
    for (const o of offers) {
      if (o.status !== "sent") continue;
      const accepted = Object.keys(o.responses || {}).filter((n) => o.responses[n].status === "accept");
      out.push(item({ source: "offer", kind: "בקשה להדרכה חדשה", title: `${o.title} — ${accepted.length ? `אישרו: ${accepted.join(", ")} · לשבץ` : "ממתין לתשובת מנחים"}`, date: o.start, owner: "תפעול", clientId: o.clientId || null, sev: accepted.length ? "high" : "medium" }, today));
    }
    // operational alerts from client files / sessions (no money here)
    for (const c of clients) {
      const live = c.sessions.filter((s) => s.status !== "cancelled").sort((a, b) => a.date.localeCompare(b.date));
      for (const s of live) {
        if (s.status === "planned" && s.date >= today && s.date <= in14 && !(c.instructors || []).length)
          out.push(item({ source: "alert", kind: "התראה", title: `אין מנחה משובץ · מפגש ${s.number || ""}`.trim(), date: s.date, owner: "תפעול", clientId: c.id, sev: "critical" }, today));
        if (s.status === "planned" && s.date < today && daysBetween(s.date, today) > 3)
          out.push(item({ source: "alert", kind: "התראה", title: "מפגש שעבר ולא סומן בוצע/בוטל", date: s.date, owner: "תפעול", clientId: c.id, sev: "medium" }, today));
      }
      const first = live[0];
      if (first && first.status === "planned" && first.date >= today && first.date <= in14)
        out.push(item({ source: "alert", kind: "🆕 לקוח חדש", title: "מפגש ראשון — לוודא מנחה, ציוד, כתובת ואיש קשר", date: first.date, owner: "תפעול", clientId: c.id, sev: "high" }, today));
      if (c.totalSessions && live.length < c.totalSessions && c.activity !== "ended")
        out.push(item({ source: "alert", kind: "התראה", title: `חסרים ${c.totalSessions - live.length} מפגשים בגאנט (הוזמנו ${c.totalSessions})`, owner: "תפעול", clientId: c.id, sev: "medium" }, today));
      if (c.activity === "paused" && !c.pauseReason) out.push(item({ source: "alert", kind: "התראה", title: "הפעילות נעצרה ולא צוינה סיבה", owner: "תפעול", clientId: c.id, sev: "medium" }, today));
      if (c.activity === "paused" && live.some((s) => s.status === "planned" && s.date >= today))
        out.push(item({ source: "alert", kind: "התראה", title: "פעילות שנעצרה — ויש מפגשים מתוכננים בגאנט", owner: "תפעול", clientId: c.id, sev: "high" }, today));
    }
    const rank = { "#dc2626": 0, "#f97316": 1, "#fcd34d": 2, "#94a3b8": 3 };
    out.sort((a, b) => rank[a.color] - rank[b.color] || (a.date || "9").localeCompare(b.date || "9"));
    return { clients, items: out };
  }

  window.TachlesClientItems = (c) => allItems().items.filter((x) => x.clientId === c.id);

  const ui = { list: "all" };

  function li(it) {
    return `<li><span class="op-sev" style="background:${it.color}"></span><div class="flex1"><div>${esc(it.title)}</div>
      <div class="small muted">${esc([it.kind, it.dateLabel, it.owner].filter(Boolean).join(" · "))}</div></div>
      <span class="cv-trello" title="מוכן לחיבור עתידי לטרלו — עדיין לא מחובר">${esc(it.trelloList)}</span></li>`;
  }

  function render() {
    const host = document.getElementById("overview");
    if (!host) return;
    const { clients, items } = allItems();
    const shown = items.filter((x) => ui.list === "all" || x.trelloList === ui.list);
    const groups = [];
    clients
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "he"))
      .forEach((c) => {
        const list = shown.filter((x) => x.clientId === c.id);
        if (list.length) groups.push({ c, list });
      });
    const general = shown.filter((x) => !x.clientId);
    const count = (l) => items.filter((x) => l === "all" || x.trelloList === l).length;
    const chip = (k, label) => `<button class="dc-f ${ui.list === k ? "on" : ""}" data-cv-list="${esc(k)}">${label} <span class="num">${count(k)}</span></button>`;

    host.innerHTML = `
      <h2 class="cv-h">משימות והתראות <span class="small muted num" style="font-weight:400">(${items.length})</span></h2>
      <div class="dc-filters">${chip("all", "הכל")}${chip(TRELLO.now, TRELLO.now)}${chip(TRELLO.wide, TRELLO.wide)}</div>
      <div class="cv-groups">${
        groups
          .map(
            (g) => `<section class="card cv-group"><h3><button class="linkbtn cv-name" data-open="${esc(g.c.id)}">${esc(g.c.name)}</button>
              <span class="chip c-slate num">${g.list.length}</span></h3><ul class="cv-items">${g.list.map(li).join("")}</ul></section>`,
          )
          .join("") +
        (general.length ? `<section class="card cv-group"><h3>כללי (לא משויך ללקוח) <span class="chip c-slate num">${general.length}</span></h3><ul class="cv-items">${general.map(li).join("")}</ul></section>` : "")
      }${!groups.length && !general.length ? '<div class="card empty">אין משימות או התראות פתוחות ✓</div>' : ""}</div>
      <p class="small muted" style="margin:8px 0 0">לחיצה על שם לקוח פותחת את התיק שלו, עם המשימות וההתראות שלו בלבד. התגית בצד (משימות מיידיות / משימות רוחב) היא הרשימה בטרלו שאליה הפריט ישויך כשיהיה חיבור — כרגע אין חיבור לטרלו.
        משימות מוסיפים ב<a href="./dashboard.html">שבועיים קדימה</a>; פריטים מהמנחים וההצעות — ב<a href="./ops.html">תפעול</a>.</p>`;
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cv-list]");
    if (b) {
      ui.list = b.dataset.cvList;
      render();
    }
  });
  window.addEventListener("tachles-clients-change", render);
  window.addEventListener("storage", (e) => {
    if ([CLIENTS_KEY, TASKS_KEY, OPS_KEY].includes(e.key)) render();
  });
  render();
})();
