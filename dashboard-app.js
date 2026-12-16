/*
 * תכל'ס — "שבועיים קדימה" dashboard (static version of /w/tachles in Meta-OS).
 *
 * - Sessions: read from the SAME storage as Clients + Gantt (read-only here).
 * - Tasks & meetings: their own storage key (editable here, own backup file).
 * - Deadlines: the system's fixed monthly deadlines (Gefen by the 15th, month close).
 * No network calls, no keys.
 */
(function () {
  "use strict";

  const CLIENTS_KEY = "tachles-clients-static-v1"; // shared with clients-app.js / gantt-app.js
  const TASKS_KEY = "tachles-tasks-static-v1";
  const { demoClients, newId } = window.TachlesDemo;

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
  const WD = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
  const weekday = (iso) => WD[new Date(iso + "T00:00:00Z").getUTCDay()];
  const dm = (iso) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;
  const monthEnd = (ym) => {
    const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0));
    return d.toISOString().slice(0, 10);
  };
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const $ = (sel) => document.querySelector(sel);

  // ---------------------------------------------------------------- storage
  function readJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }
  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }
  /** Clients come from the shared store; seeded with demo data only if empty (same rule as Clients/Gantt). */
  function loadClients() {
    const data = readJson(CLIENTS_KEY);
    if (Array.isArray(data)) return data;
    const seed = demoClients();
    writeJson(CLIENTS_KEY, seed);
    return seed;
  }

  /** Demo tasks & meetings (invented), relative to today. */
  function demoTasks() {
    const t = todayIso();
    const mk = (kind, offset, title, owner, extra) => Object.assign({ id: newId(), kind, date: addDays(t, offset), title, owner, done: false }, extra || {});
    return [
      mk("task", -2, "לשלוח לבתי הספר אישור מועדים לינואר (דמה)", "תפעול"),
      mk("task", 1, "להכין חשבוניות לחודש הנוכחי (דמה)", "ניהול"),
      mk("task", 3, "לסגור תוכן למפגש 7 — תיכון אורנים (דמה)", "תוכן"),
      mk("task", 6, "שיבוץ מנחה ליסודי שקד (דמה)", "תפעול"),
      mk("task", 10, "עדכון סילבוס השתלמות מורים (דמה)", "תוכן"),
      mk("meeting", 2, "שיחת היכרות — רכזת חטיבת הדקל (דמה)", "ניהול", { time: "10:00" }),
      mk("meeting", 8, "ישיבת צוות מנחים (דמה)", "תפעול", { time: "16:30" }),
    ];
  }
  function loadTasks() {
    const data = readJson(TASKS_KEY);
    if (Array.isArray(data)) return data;
    const seed = demoTasks();
    writeJson(TASKS_KEY, seed);
    return seed;
  }

  let clients = [];
  let tasks = [];
  let saveOk = true;
  const saveTasks = () => {
    saveOk = writeJson(TASKS_KEY, tasks);
    render();
  };

  // ---------------------------------------------------------------- model
  /** Fixed monthly deadlines (same rules as Meta-OS ops engine). */
  function systemDeadlines(today) {
    const d = Number(today.slice(8, 10));
    const ym = today.slice(0, 7);
    const out = [];
    if (d <= 15) out.push({ title: 'הזנת חודש קדימה בגפ"ן', due: `${ym}-15`, critical: d >= 8 });
    const end = monthEnd(ym);
    if (daysBetween(today, end) <= 7) out.push({ title: "סיכום חודשי למנחים + סגירת תשלומים", due: end, critical: true });
    return out;
  }

  const RANGES = { week: [7, "שבוע"], two: [14, "שבועיים"], month: [30, "חודש"] };
  const MN = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

  /** Every non-cancelled session with readiness reasons (used by the range view AND the calendar). */
  function allSessions() {
    return clients
      .flatMap((c) =>
        c.sessions
          .filter((s) => s.status !== "cancelled" && s.date)
          .map((s) => {
            const reasons = [];
            if (!c.instructors || !c.instructors.length) reasons.push("אין מנחה משובץ");
            if (!s.topic) reasons.push("אין נושא / תוכן למפגש");
            if (!s.time) reasons.push("אין שעות");
            if (c.activity === "paused") reasons.push("פעילות הלקוח נעצרה");
            return {
              key: c.id + "|" + s.id,
              date: s.date,
              time: s.time || "",
              start: s.time ? s.time.split(/[–-]/)[0] : "",
              client: c.name,
              number: s.number,
              topic: s.topic || "",
              status: s.status,
              instructors: c.instructors || [],
              audience: c.audience || "",
              city: c.city || "",
              reasons,
            };
          }),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.client.localeCompare(b.client, "he"));
  }

  function build() {
    const today = todayIso();
    const len = RANGES[ui.range][0];
    const end = addDays(today, len - 1);
    const inWin = (d) => !!d && d >= today && d <= end;
    const every = allSessions();
    const sessions = every.filter((x) => inWin(x.date));

    const open = tasks.filter((t) => !t.done);
    const taskItems = open
      .filter((t) => t.kind === "task" && t.date <= end)
      .map((t) => ({ key: t.id, date: t.date, label: t.title, sub: t.owner ? "אחראי: " + t.owner : "", overdue: t.date < today, task: t }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const meetings = open
      .filter((t) => t.kind === "meeting" && inWin(t.date))
      .map((t) => ({ key: t.id, date: t.date, label: (t.time ? t.time + " " : "") + t.title, sub: t.owner ? "אחראי: " + t.owner : "", task: t }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));

    const unmarked = clients.reduce((n, c) => n + c.sessions.filter((s) => s.status === "planned" && s.date < today).length, 0);
    const soonNotReady = sessions.filter((s) => s.reasons.length && s.date <= addDays(today, 3)).length;

    return {
      today,
      end,
      len,
      every,
      days: Array.from({ length: len }, (_, i) => addDays(today, i)).map((iso) => ({ iso, label: weekday(iso) + " " + dm(iso), today: iso === today })),
      sessions,
      tasks: taskItems.filter((t) => !t.overdue),
      overdue: taskItems.filter((t) => t.overdue).map((t) => Object.assign({}, t, { sub: (t.sub ? t.sub + " · " : "") + "היה עד " + dm(t.date), tone: "bad" })),
      meetings,
      openTasks: open,
      deadlines: systemDeadlines(today),
      critical: unmarked + soonNotReady,
      criticalParts: { unmarked, soonNotReady },
    };
  }

  // ---------------------------------------------------------------- UI
  const ui = { tab: "sessions", range: "week", openRows: new Set(), adding: null, fReady: "all", fIns: "", calMonth: null, calDay: null };

  function stat(label, value, tone, sub) {
    const color = tone === "bad" ? "var(--red)" : tone === "warn" ? "var(--amber)" : tone === "good" ? "var(--green)" : "inherit";
    return '<div class="panel"><div class="small muted">' + label + '</div><div class="num" style="font-size:26px;font-weight:700;color:' + color + '">' + value + "</div>" + (sub ? '<div class="small muted">' + sub + "</div>" : "") + "</div>";
  }

  /** Task / meeting rows (unchanged behaviour: details, mark done, delete). */
  function row(i) {
    const open = ui.openRows.has(i.key);
    const dot = i.tone === "bad" ? '<span class="dot" style="background:#ef4444"></span>' : "";
    return '<li class="tw-row"><div class="tw-line">' + dot + '<span class="tw-label ellipsis">' + esc(i.label) + "</span>" +
      '<button class="linkbtn tw-more" data-toggle="' + esc(i.key) + '">' + (open ? "פחות ▲" : "פרטים ▼") + "</button></div>" +
      (open
        ? '<div class="tw-detail">' + (i.sub ? "<p>" + esc(i.sub) + "</p>" : "") +
          '<div class="btns" style="margin-top:6px"><button class="g-mini" data-done="' + esc(i.task.id) + '">✓ סימון כבוצע</button><button class="g-mini danger" data-del="' + esc(i.task.id) + '">מחיקה</button></div></div>'
        : "") +
      "</li>";
  }
  function lane(days, items, overdue, empty) {
    const groups = (overdue.length ? [{ iso: "overdue", label: "באיחור", list: overdue }] : []).concat(
      days.map((d) => Object.assign({}, d, { list: items.filter((i) => i.date === d.iso) })).filter((g) => g.list.length),
    );
    if (!groups.length) return '<div class="card empty">' + empty + "</div>";
    return '<div class="card" style="overflow:hidden">' + groups
      .map((g) => '<section class="tw-group"><h3 class="tw-day ' + (g.iso === "overdue" ? "tw-late" : g.today ? "tw-today" : "") + '">' + g.label + (g.today ? ' <span style="font-weight:400">· היום</span>' : "") + '</h3><ul class="tw-list">' + g.list.map(row).join("") + "</ul></section>")
      .join("") + "</div>";
  }

  // ---- sessions: day cards
  function sessionRow(s) {
    const open = ui.openRows.has(s.key);
    const ready = !s.reasons.length;
    return '<li class="dc-row' + (open ? " open" : "") + '"><button class="dc-line" data-toggle="' + esc(s.key) + '" aria-expanded="' + open + '">' +
      '<span class="dot ' + (ready ? "d-green" : "d-amber") + '" title="' + (ready ? "מוכנה" : "חסר משהו") + '"></span>' +
      '<span class="dc-time num">' + esc(s.start || "—") + "</span>" +
      '<span class="dc-name ellipsis">' + esc(s.client) + "</span>" +
      '<span class="dc-meta">מפ׳ ' + esc(s.number != null ? s.number : "?") + "</span>" +
      '<span class="dc-caret">' + (open ? "▲" : "▼") + "</span></button>" +
      (open
        ? '<div class="dc-detail"><div><b>שעות:</b> ' + esc(s.time || "לא הוזנו") + "</div>" +
          "<div><b>נושא:</b> " + esc(s.topic || "—") + "</div>" +
          "<div><b>מנחה:</b> " + esc(s.instructors.join(", ") || "—") + "</div>" +
          (s.audience ? "<div><b>קהל:</b> " + esc(s.audience) + "</div>" : "") +
          (s.reasons.length ? '<ul class="tw-miss">' + s.reasons.map((r) => "<li>" + esc(r) + "</li>").join("") + "</ul>" : '<div style="color:var(--green)">✓ מוכנה</div>') +
          '<a class="g-mini" href="./gantt.html" style="display:inline-block;margin-top:6px">עריכה בגאנט ←</a></div>'
        : "") +
      "</li>";
  }
  function filterSessions(list) {
    return list.filter((s) => (ui.fReady === "all" || (ui.fReady === "warn" ? s.reasons.length : !s.reasons.length)) && (!ui.fIns || (ui.fIns === "__none" ? !s.instructors.length : s.instructors.includes(ui.fIns))));
  }
  function dayCards(m) {
    const names = [...new Set(m.sessions.flatMap((s) => s.instructors))].sort((a, b) => a.localeCompare(b, "he"));
    const list = filterSessions(m.sessions);
    const warn = m.sessions.filter((s) => s.reasons.length).length;
    const chip = (v, label) => '<button class="dc-f' + (ui.fReady === v ? " on" : "") + '" data-fready="' + v + '">' + label + "</button>";
    const filters = '<div class="dc-filters">' + chip("all", "הכל " + m.sessions.length) + chip("warn", "חסר משהו " + warn) + chip("ok", "מוכנות " + (m.sessions.length - warn)) +
      '<select class="field dc-ins" id="fIns" aria-label="סינון לפי מנחה"><option value="">כל המנחים</option><option value="__none"' + (ui.fIns === "__none" ? " selected" : "") + ">ללא מנחה</option>" +
      names.map((n) => '<option value="' + esc(n) + '"' + (ui.fIns === n ? " selected" : "") + ">" + esc(n) + "</option>").join("") + "</select></div>";
    const days = m.days.filter((d) => list.some((s) => s.date === d.iso) || (d.today && m.len === 7));
    if (!list.length) return filters + '<div class="card empty">אין הדרכות ' + (ui.fReady !== "all" || ui.fIns ? "שמתאימות לסינון " : "") + "בטווח הזה</div>";
    return filters + '<div class="dc-grid">' + days
      .map((d) => {
        const items = list.filter((s) => s.date === d.iso);
        return '<section class="card dc-card' + (d.today ? " dc-today" : "") + '"><h3>' + d.label + (d.today ? ' <span class="chip c-sky">היום</span>' : "") + '<span class="small muted num" style="margin-inline-start:auto">' + items.length + "</span></h3>" +
          (items.length ? '<ul class="dc-list">' + items.map(sessionRow).join("") + "</ul>" : '<p class="small muted" style="margin:6px 0 0">אין הדרכות</p>') + "</section>";
      })
      .join("") + "</div>";
  }

  function grid(m) {
    const cell = (items) => '<div class="tw-cell">' + items.map((i) => '<span class="tw-chip ' + (i.tone === "warn" ? "c-amber" : i.tone === "bad" ? "tw-chip-bad" : "c-slate") + '" title="' + esc(i.sub || "") + '">' + esc(i.label) + "</span>").join("") + "</div>";
    const sess = m.sessions.map((s) => ({ date: s.date, label: (s.start ? s.start + " · " : "") + s.client, sub: s.reasons.join(", "), tone: s.reasons.length ? "warn" : "" }));
    return '<div class="card g-scroll"><div class="tw-grid" style="min-width:640px"><div class="tw-gh">יום</div><div class="tw-gh">הדרכות</div><div class="tw-gh">משימות</div><div class="tw-gh">פגישות</div>' +
      (m.overdue.length ? '<div class="tw-gd tw-late">באיחור</div><div></div>' + cell(m.overdue) + "<div></div>" : "") +
      m.days.map((d) => {
        const s = sess.filter((x) => x.date === d.iso), t = m.tasks.filter((x) => x.date === d.iso), mt = m.meetings.filter((x) => x.date === d.iso);
        if (m.len > 7 && !s.length && !t.length && !mt.length && !d.today) return "";
        return '<div class="tw-gd' + (d.today ? " tw-today" : !s.length && !t.length && !mt.length ? " tw-empty" : "") + '">' + d.label + "</div>" + cell(s) + cell(t) + cell(mt);
      }).join("") + "</div></div>";
  }

  // ---- monthly "fridge" calendar
  function calendar(m) {
    const thisMonth = m.today.slice(0, 7);
    const lastAllowed = addDays(m.today, 30).slice(0, 7);
    const ym = ui.calMonth && ui.calMonth >= thisMonth && ui.calMonth <= lastAllowed ? ui.calMonth : thisMonth;
    const [y, mo] = ym.split("-").map(Number);
    const first = ym + "-01";
    const startDow = new Date(first + "T00:00:00Z").getUTCDay();
    const days = Number(monthEnd(ym).slice(8));
    const sess = m.every.filter((s) => s.date.slice(0, 7) === ym);
    const tsk = m.openTasks.filter((t) => t.date.slice(0, 7) === ym);
    const cells = [];
    for (let i = 0; i < startDow; i++) cells.push('<div class="cal-cell cal-pad"></div>');
    for (let d = 1; d <= days; d++) {
      const iso = ym + "-" + pad(d);
      const s = sess.filter((x) => x.date === iso);
      const warn = s.filter((x) => x.reasons.length && x.status === "planned").length;
      const t = tsk.filter((x) => x.date === iso);
      const cls = ["cal-cell"];
      if (iso === m.today) cls.push("cal-today");
      if (iso < m.today) cls.push("cal-past");
      if (ui.calDay === iso) cls.push("cal-sel");
      if (s.length) cls.push("cal-has");
      cells.push('<button class="' + cls.join(" ") + '" data-cal-day="' + iso + '" aria-label="' + d + " " + MN[mo - 1] + (s.length ? " · " + s.length + " הדרכות" : "") + '"><span class="cal-d num">' + d + "</span>" +
        (s.length ? '<span class="cal-badge' + (warn ? " cal-warn" : "") + '">' + s.length + '<span class="cal-bl"> הדרכות</span></span>' : "") +
        (t.length ? '<span class="cal-dots">' + t.slice(0, 3).map((x) => '<i class="' + (x.kind === "meeting" ? "cal-m" : "cal-t") + '"></i>').join("") + "</span>" : "") + "</button>");
    }
    const sel = ui.calDay && ui.calDay.slice(0, 7) === ym ? ui.calDay : null;
    let detail = '<p class="small muted" style="margin:10px 0 0">לחצו על יום כדי לראות את ההדרכות שבו.</p>';
    if (sel) {
      const s = sess.filter((x) => x.date === sel);
      const t = tsk.filter((x) => x.date === sel);
      detail = '<div class="cal-detail"><h4>' + weekday(sel) + " " + dm(sel) + "</h4>" +
        (s.length ? '<ul class="dc-list">' + s.map(sessionRow).join("") + "</ul>" : '<p class="small muted" style="margin:0">אין הדרכות ביום הזה.</p>') +
        (t.length ? '<ul class="cal-tasks">' + t.map((x) => "<li>" + (x.kind === "meeting" ? "📅 " : "☐ ") + esc((x.time ? x.time + " " : "") + x.title) + "</li>").join("") + "</ul>" : "") + "</div>";
    }
    return '<section class="card cal" id="calendar"><div class="cal-head"><button class="g-mini" data-cal-nav="-1" ' + (ym <= thisMonth ? "disabled" : "") + ' aria-label="חודש קודם">→</button>' +
      "<h2>" + MN[mo - 1] + " " + y + '</h2><button class="g-mini" data-cal-nav="1" ' + (ym >= lastAllowed ? "disabled" : "") + ' aria-label="חודש הבא">←</button>' +
      '<span class="small muted cal-legend"><span class="cal-badge">2</span> הדרכות · <span class="cal-badge cal-warn">1</span> חסר משהו · <i class="cal-t"></i> משימה · <i class="cal-m"></i> פגישה</span></div>' +
      '<div class="cal-grid">' + WD.map((w) => '<div class="cal-wd">' + w + "</div>").join("") + cells.join("") + "</div>" + detail + "</section>";
  }

  function addForm() {
    if (!ui.adding) return "";
    const isMeeting = ui.adding === "meeting";
    return '<form id="twAdd" class="panel" style="margin-top:12px"><h4>' + (isMeeting ? "פגישה חדשה" : "משימה חדשה") + '</h4><div class="grid2">' +
      '<label class="f"><span>כותרת *</span><input class="field" name="title" required maxlength="140"></label>' +
      '<label class="f"><span>תאריך *</span><input class="field" type="date" name="date" required value="' + todayIso() + '"></label>' +
      (isMeeting ? '<label class="f"><span>שעה</span><input class="field" name="time" dir="ltr" placeholder="10:00"></label>' : "") +
      '<label class="f"><span>אחראי</span><select class="field" name="owner"><option>ניהול</option><option>תפעול</option><option>תוכן</option><option>פיננסים</option><option>מנחה</option></select></label></div>' +
      '<div class="btns"><button type="submit" class="primary">הוספה</button><button type="button" data-cancel-add>ביטול</button></div></form>';
  }

  function render() {
    const m = build();
    $("#range").textContent = dm(m.today) + "–" + dm(m.end);
    $("#saveErr").hidden = saveOk;
    $("#rangeSel").innerHTML = Object.keys(RANGES).map((k) => '<button class="' + (ui.range === k ? "on" : "") + '" data-range="' + k + '" aria-pressed="' + (ui.range === k) + '">' + RANGES[k][1] + "</button>").join("");

    const notReady = m.sessions.filter((s) => s.reasons.length).length;
    $("#stats").innerHTML =
      stat("הדרכות ב" + RANGES[ui.range][1], m.sessions.length) +
      stat("הדרכות לא מוכנות", notReady, notReady ? "warn" : "good") +
      stat("משימות באיחור", m.overdue.length, m.overdue.length ? "bad" : "good") +
      stat("התראות קריטיות", m.critical, m.critical ? "bad" : "good", m.critical ? m.criticalParts.unmarked + " לא סומנו · " + m.criticalParts.soonNotReady + " לא מוכנות ב-3 ימים" : "");

    $("#deadlines").innerHTML = m.deadlines.length
      ? '<details class="tw-deadlines"><summary>⏰ ' + m.deadlines.length + " דדליינים קרובים" + (m.deadlines.some((d) => d.critical) ? ' <b style="color:var(--red)">· כולל קריטי</b>' : "") + "</summary><ul>" +
        m.deadlines.map((d) => "<li " + (d.critical ? 'style="color:#991b1b"' : "") + ">" + esc(d.title) + ' — עד <span class="num">' + dm(d.due) + "</span></li>").join("") + "</ul></details>"
      : "";

    const counts = { sessions: m.sessions.length, tasks: m.tasks.length + m.overdue.length, meetings: m.meetings.length };
    $("#tabs").innerHTML = [["sessions", "הדרכות"], ["tasks", "משימות"], ["meetings", "פגישות"], ["all", "הכל"]]
      .map(([id, label]) => '<button role="tab" aria-selected="' + (ui.tab === id) + '" class="' + (ui.tab === id ? "on" : "") + '" data-tab="' + id + '">' + label + (id !== "all" ? ' <span class="num tw-count">' + counts[id] + "</span>" : "") + "</button>")
      .join("");
    $("#addBtns").innerHTML = ui.tab === "tasks" ? '<button class="g-mini" data-add="task">+ משימה</button>' : ui.tab === "meetings" ? '<button class="g-mini" data-add="meeting">+ פגישה</button>' : "";

    $("#board").innerHTML = addForm() + '<div style="margin-top:12px">' +
      (ui.tab === "all" ? grid(m) : ui.tab === "sessions" ? dayCards(m) : lane(m.days, ui.tab === "tasks" ? m.tasks : m.meetings, ui.tab === "tasks" ? m.overdue : [], ui.tab === "tasks" ? "אין משימות עם דדליין בטווח" : "אין פגישות בטווח")) + "</div>";
    $("#cal").innerHTML = calendar(m);
  }

  // ---------------------------------------------------------------- backup (tasks & meetings)
  function exportTasks() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(tasks, null, 2)], { type: "application/json" }));
    a.download = `tachles-tasks_${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importTasks(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(String(r.result));
        if (!Array.isArray(data) || !data.every((t) => t && typeof t.title === "string" && typeof t.date === "string" && (t.kind === "task" || t.kind === "meeting")))
          throw new Error("format");
        if (!confirm(`לייבא ${data.length} משימות ופגישות? הרשימה הנוכחית בדפדפן הזה תוחלף.`)) return;
        tasks = data;
        saveTasks();
      } catch (e) {
        alert("הקובץ לא תקין — צריך קובץ משימות שיוצא מהמסך הזה (ייצוא משימות).");
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- events
  document.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    const d = t.dataset;
    if (d.tab) return (ui.tab = d.tab), (ui.adding = null), render();
    if (d.range && RANGES[d.range]) return (ui.range = d.range), render();
    if (d.fready) return (ui.fReady = d.fready), render();
    if (d.calDay) return (ui.calDay = ui.calDay === d.calDay ? null : d.calDay), render();
    if (d.calNav) {
      const base = (ui.calMonth || todayIso().slice(0, 7)) + "-15";
      const next = new Date(base + "T00:00:00Z");
      next.setUTCMonth(next.getUTCMonth() + Number(d.calNav));
      ui.calMonth = next.toISOString().slice(0, 7);
      ui.calDay = null;
      return render();
    }
    if (d.toggle) {
      ui.openRows.has(d.toggle) ? ui.openRows.delete(d.toggle) : ui.openRows.add(d.toggle);
      return render();
    }
    if (d.add) return (ui.adding = d.add), render();
    if (d.cancelAdd !== undefined) return (ui.adding = null), render();
    if (d.done) {
      tasks = tasks.map((x) => (x.id === d.done ? Object.assign({}, x, { done: true }) : x));
      return saveTasks();
    }
    if (d.del) {
      if (!confirm("למחוק את הפריט?")) return;
      tasks = tasks.filter((x) => x.id !== d.del);
      return saveTasks();
    }
    if (t.id === "exportTasks") return exportTasks();
    if (t.id === "resetTasks") {
      if (!confirm("להחזיר את משימות ופגישות הדמה? הרשימה בדפדפן הזה תוחלף.")) return;
      tasks = demoTasks();
      return saveTasks();
    }
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "twAdd") return;
    e.preventDefault();
    const f = e.target;
    const title = f.elements.title.value.trim();
    if (!title || !f.elements.date.value) return;
    tasks = tasks.concat([
      { id: newId(), kind: ui.adding, date: f.elements.date.value, title, owner: f.elements.owner.value, time: f.elements.time ? f.elements.time.value.trim() : "", done: false },
    ]);
    ui.adding = null;
    saveTasks();
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "fIns") return (ui.fIns = e.target.value), render();
    if (e.target.id === "importTasks" && e.target.files[0]) {
      importTasks(e.target.files[0]);
      e.target.value = "";
    }
  });
  // Clients/Gantt changed in another tab → refresh sessions
  window.addEventListener("storage", (e) => {
    if (e.key === CLIENTS_KEY) clients = loadClients();
    if (e.key === TASKS_KEY) tasks = loadTasks();
    if (e.key === CLIENTS_KEY || e.key === TASKS_KEY) render();
  });

  // ---------------------------------------------------------------- start
  clients = loadClients();
  tasks = loadTasks();
  render();
})();
