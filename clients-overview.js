/*
 * תכל'ס — bottom of the Clients page: what used to be the separate "בתי ספר" page,
 * merged here (no leads, no money — financial figures live in "ניהול פיננסי").
 *
 * 1. Active clients: name, age group, program type, progress, open tasks related to them.
 * 2. Upcoming sessions + alerts.
 * Read-only: reads the shared client store, dashboard tasks and the ops inbox. No network calls.
 */
(function () {
  "use strict";

  const CLIENTS_KEY = "tachles-clients-static-v1";
  const TASKS_KEY = "tachles-tasks-static-v1";
  const OPS_KEY = "tachles-ops-static-v1";
  const ACTIVITY = { active: ["פעיל", "c-green"], "not-started": ["טרם התחיל", "c-slate"], paused: ["בהקפאה", "c-amber"], ended: ["הסתיים", "c-slate"] };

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
  const DOW = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
  const dm = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}` : "");
  const dayLabel = (iso) => `${DOW[new Date(iso + "T00:00:00Z").getUTCDay()]} ${dm(iso)}`;
  function readJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }
  /** Program type = the part before "—" in the client file's program field. */
  const programType = (p) => (p || "").split(/\s+[—-]\s+/)[0] || "—";
  /** Name without the "(דמה)" suffix, for matching task titles. */
  const core = (name) => (name || "").replace(/\s*\(.*?\)\s*/g, " ").trim();

  function openTasksFor(c, tasks, inbox) {
    const key = core(c.name);
    const out = [];
    if (key)
      tasks
        .filter((t) => !t.done && core(t.title).includes(key))
        .forEach((t) => out.push({ text: t.title, date: t.date, late: t.kind === "task" && t.date < todayIso(), kind: t.kind === "meeting" ? "פגישה" : "משימה" }));
    inbox.filter((x) => x.status === "open" && x.client === c.name).forEach((x) => out.push({ text: x.note || "משוב מנחה", date: x.date, kind: x.kind === "request" ? "בקשת מנחה" : "משוב מנחה" }));
    return out;
  }

  function render() {
    const host = document.getElementById("overview");
    if (!host) return;
    const clients = readJson(CLIENTS_KEY);
    if (!Array.isArray(clients)) return (host.innerHTML = "");
    const tasksRaw = readJson(TASKS_KEY);
    const tasks = Array.isArray(tasksRaw) ? tasksRaw : [];
    const ops = readJson(OPS_KEY);
    const inbox = ops && Array.isArray(ops.inbox) ? ops.inbox : [];
    const today = todayIso();

    // 1. active clients
    const active = clients.filter((c) => c.activity !== "ended").sort((a, b) => a.name.localeCompare(b.name, "he"));
    const rows = active
      .map((c) => {
        const live = c.sessions.filter((s) => s.status !== "cancelled");
        const done = live.filter((s) => s.status === "done").length;
        const total = Number(c.totalSessions) || live.length;
        const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
        const [actLabel, actChip] = ACTIVITY[c.activity] || [c.activity || "—", "c-slate"];
        const open = openTasksFor(c, tasks, inbox);
        return `<tr>
          <td><button class="linkbtn cv-name" data-open="${esc(c.id)}">${esc(c.name)}</button></td>
          <td class="small">${esc(c.audience || "—")}</td>
          <td class="small">${esc(programType(c.program))}</td>
          <td><span class="chip ${actChip}">${actLabel}</span></td>
          <td><div class="cv-prog"><span class="sc-bar" style="flex:1;margin:0"><span style="width:${pct}%;background:#0f766e"></span></span><span class="small num">${done}/${esc(total)}</span></div></td>
          <td class="small">${
            open.length
              ? `<ul class="cv-tasks">${open
                  .map((t) => `<li${t.late ? ' class="cv-late"' : ""}>${esc(t.kind)}: ${esc(t.text)}${t.date ? ` <span class="num muted">${dm(t.date)}</span>` : ""}</li>`)
                  .join("")}</ul>`
              : '<span class="muted">—</span>'
          }</td></tr>`;
      })
      .join("");

    // 2a. upcoming sessions (next 14 days)
    const in14 = addDays(today, 14);
    const upcoming = clients
      .flatMap((c) => c.sessions.filter((s) => s.status === "planned" && s.date >= today && s.date <= in14).map((s) => Object.assign({ c }, s)))
      .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))
      .slice(0, 12);

    // 2b. alerts (operational only — no leads, no money)
    const alerts = [];
    for (const c of clients) {
      for (const s of c.sessions) {
        if (s.status === "cancelled") continue;
        if (s.status === "planned" && s.date >= today && s.date <= in14 && !(c.instructors || []).length) alerts.push({ sev: "#dc2626", title: "אין מנחה משובץ", detail: `${c.name} · ${dm(s.date)}` });
        if (s.status === "planned" && s.date < today && daysBetween(s.date, today) > 3) alerts.push({ sev: "#fcd34d", title: "מפגש שעבר ולא סומן", detail: `${c.name} · ${dm(s.date)}` });
      }
      const n = c.sessions.filter((s) => s.status !== "cancelled").length;
      if (c.totalSessions && n < c.totalSessions && c.activity !== "ended") alerts.push({ sev: "#f97316", title: `חסרים ${c.totalSessions - n} מפגשים בגאנט`, detail: `${c.name} · הוזמנו ${c.totalSessions}, משובצים ${n}` });
      if (c.activity === "paused" && c.sessions.some((s) => s.status === "planned" && s.date >= today)) alerts.push({ sev: "#f97316", title: "לקוח בהקפאה עם מפגשים מתוכננים", detail: c.name });
    }
    const rank = { "#dc2626": 0, "#f97316": 1, "#fcd34d": 2 };
    alerts.sort((a, b) => rank[a.sev] - rank[b.sev]);

    host.innerHTML = `
      <h2 class="cv-h">לקוחות פעילים <span class="small muted num" style="font-weight:400">(${active.length})</span></h2>
      <div class="card g-scroll"><table class="g-table cv-table"><thead><tr><th>לקוח</th><th>שכבת גיל</th><th>סוג תוכנית</th><th>סטטוס</th><th>התקדמות (מפגשים)</th><th>משימות פתוחות</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="muted small">אין לקוחות פעילים.</td></tr>'}</tbody></table></div>
      <p class="small muted" style="margin:6px 0 0">משימות פתוחות = משימות ופגישות מ"שבועיים קדימה" ששם הלקוח מופיע בכותרת שלהן, ופריטים פתוחים מהמנחים (תפעול).</p>
      <div class="sc-grid">
        <section class="card sc-panel"><h3>פעילויות קרובות <span class="small muted" style="font-weight:400">(${upcoming.length})</span></h3>${
          upcoming.length
            ? `<ul class="op-inbox">${upcoming
                .map(
                  (s) => `<li><span class="num nowrap" style="min-width:64px">${dayLabel(s.date)}</span><div class="flex1"><div style="font-weight:500">${esc(s.c.name)}${s.number ? ` · מפגש ${esc(s.number)}` : ""}</div>
                  <div class="small muted">${esc([s.time, s.topic, (s.c.instructors || []).join(", ") || "⚠️ אין מנחה"].filter(Boolean).join(" · "))}</div></div></li>`,
                )
                .join("")}</ul><p class="small muted" style="margin:8px 0 0"><a href="./dashboard.html">לשבועיים קדימה ←</a></p>`
            : '<p class="small muted" style="margin:0">אין מפגשים מתוכננים בשבועיים הקרובים.</p>'
        }</section>
        <section class="card sc-panel"><h3>התראות <span class="small muted" style="font-weight:400">(${alerts.length})</span></h3>${
          alerts.length
            ? `<ul class="op-alerts" style="border:0">${alerts
                .map((a) => `<li><span class="op-sev" style="background:${a.sev}"></span><div class="flex1"><div>${esc(a.title)}</div><div class="small muted">${esc(a.detail)}</div></div></li>`)
                .join("")}</ul>`
            : '<p class="small muted" style="margin:0">אין התראות ✓</p>'
        }</section>
      </div>`;
  }

  window.addEventListener("tachles-clients-change", render);
  window.addEventListener("storage", (e) => {
    if ([CLIENTS_KEY, TASKS_KEY, OPS_KEY].includes(e.key)) render();
  });
  render();
})();
