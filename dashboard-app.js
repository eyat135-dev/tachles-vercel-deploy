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

  function build() {
    const today = todayIso();
    const end = addDays(today, 13);
    const inWin = (d) => !!d && d >= today && d <= end;

    const sessions = clients
      .flatMap((c) =>
        c.sessions
          .filter((s) => s.status !== "cancelled" && inWin(s.date))
          .map((s) => {
            const reasons = [];
            if (!c.instructors || !c.instructors.length) reasons.push("אין מנחה משובץ");
            if (!s.topic) reasons.push("אין נושא / תוכן למפגש");
            if (!s.time) reasons.push("אין שעות");
            if (c.activity === "paused") reasons.push("הלקוח בהקפאה");
            return {
              key: c.id + "|" + s.id,
              date: s.date,
              label: `${s.time ? s.time.split(/[–-]/)[0] + " · " : ""}${c.name}`,
              sub: `מפגש ${s.number != null ? s.number : "?"}${s.topic ? " — " + s.topic : ""} · ${(c.instructors || []).join(", ") || "ללא מנחה"}`,
              tone: reasons.length ? "warn" : "ok",
              detail: reasons,
              link: "./gantt.html",
            };
          }),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label, "he"));

    const open = tasks.filter((t) => !t.done);
    const taskItems = open
      .filter((t) => t.kind === "task" && t.date <= end)
      .map((t) => ({ key: t.id, date: t.date, label: t.title, sub: t.owner ? "אחראי: " + t.owner : "", overdue: t.date < today, task: t }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const meetings = open
      .filter((t) => t.kind === "meeting" && inWin(t.date))
      .map((t) => ({ key: t.id, date: t.date, label: `${t.time ? t.time + " " : ""}${t.title}`, sub: t.owner ? "אחראי: " + t.owner : "", task: t }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));

    // "critical alerts": past sessions never marked + upcoming 3 days not ready
    const unmarked = clients.reduce((n, c) => n + c.sessions.filter((s) => s.status === "planned" && s.date < today).length, 0);
    const soonNotReady = sessions.filter((s) => s.detail.length && s.date <= addDays(today, 3)).length;

    return {
      today,
      end,
      days: Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((iso) => ({ iso, label: `${weekday(iso)} ${dm(iso)}`, today: iso === today })),
      sessions,
      tasks: taskItems.filter((t) => !t.overdue),
      overdue: taskItems.filter((t) => t.overdue).map((t) => Object.assign({}, t, { sub: `${t.sub ? t.sub + " · " : ""}היה עד ${dm(t.date)}`, tone: "bad" })),
      meetings,
      deadlines: systemDeadlines(today),
      critical: unmarked + soonNotReady,
      criticalParts: { unmarked, soonNotReady },
    };
  }

  // ---------------------------------------------------------------- UI
  const ui = { tab: "sessions", openRows: new Set(), adding: null };

  function stat(label, value, tone, sub) {
    const color = tone === "bad" ? "var(--red)" : tone === "warn" ? "var(--amber)" : tone === "good" ? "var(--green)" : "inherit";
    return `<div class="panel"><div class="small muted">${label}</div><div class="num" style="font-size:26px;font-weight:700;color:${color}">${value}</div>${sub ? `<div class="small muted">${sub}</div>` : ""}</div>`;
  }

  function row(i) {
    const open = ui.openRows.has(i.key);
    const more = !!(i.sub || (i.detail && i.detail.length) || i.task);
    const dot = i.tone ? `<span class="dot ${i.tone === "warn" ? "d-amber" : i.tone === "bad" ? "" : "d-green"}" ${i.tone === "bad" ? 'style="background:#ef4444"' : ""}></span>` : "";
    return `<li class="tw-row">
      <div class="tw-line">${dot}
        ${i.link ? `<a href="${i.link}" class="tw-label ellipsis">${esc(i.label)}</a>` : `<span class="tw-label ellipsis">${esc(i.label)}</span>`}
        ${i.detail && i.detail.length ? `<span class="chip c-amber">${i.detail.length} חוסרים</span>` : ""}
        ${more ? `<button class="linkbtn tw-more" data-toggle="${esc(i.key)}">${open ? "פחות ▲" : "פרטים ▼"}</button>` : ""}
      </div>
      ${
        open
          ? `<div class="tw-detail">${i.sub ? `<p>${esc(i.sub)}</p>` : ""}${
              i.detail && i.detail.length ? `<ul class="tw-miss">${i.detail.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""
            }${
              i.task
                ? `<div class="btns" style="margin-top:6px"><button class="g-mini" data-done="${esc(i.task.id)}">✓ סימון כבוצע</button><button class="g-mini danger" data-del="${esc(i.task.id)}">מחיקה</button></div>`
                : ""
            }</div>`
          : ""
      }
    </li>`;
  }

  function lane(days, items, overdue, empty) {
    const groups = (overdue.length ? [{ iso: "overdue", label: "באיחור", list: overdue }] : []).concat(
      days.map((d) => Object.assign({}, d, { list: items.filter((i) => i.date === d.iso) })).filter((g) => g.list.length),
    );
    if (!groups.length) return `<div class="card empty">${empty}</div>`;
    return `<div class="card" style="overflow:hidden">${groups
      .map(
        (g) => `<section class="tw-group"><h3 class="tw-day ${g.iso === "overdue" ? "tw-late" : g.today ? "tw-today" : ""}">${g.label}${g.today ? ' <span style="font-weight:400">· היום</span>' : ""}</h3>
        <ul class="tw-list">${g.list.map(row).join("")}</ul></section>`,
      )
      .join("")}</div>`;
  }

  function grid(m) {
    const cell = (items) =>
      `<div class="tw-cell">${items
        .map((i) => `<span class="tw-chip ${i.tone === "warn" ? "c-amber" : i.tone === "bad" ? "tw-chip-bad" : "c-slate"}" title="${esc(i.sub || "")}">${esc(i.label)}</span>`)
        .join("")}</div>`;
    return `<div class="card g-scroll"><div class="tw-grid" style="min-width:640px">
      <div class="tw-gh">יום</div><div class="tw-gh">הדרכות</div><div class="tw-gh">משימות</div><div class="tw-gh">פגישות</div>
      ${m.overdue.length ? `<div class="tw-gd tw-late">באיחור</div><div></div>${cell(m.overdue)}<div></div>` : ""}
      ${m.days
        .map((d) => {
          const s = m.sessions.filter((x) => x.date === d.iso), t = m.tasks.filter((x) => x.date === d.iso), mt = m.meetings.filter((x) => x.date === d.iso);
          const cls = d.today ? " tw-today" : !s.length && !t.length && !mt.length ? " tw-empty" : "";
          return `<div class="tw-gd${cls}">${d.label}</div>${cell(s)}${cell(t)}${cell(mt)}`;
        })
        .join("")}
    </div></div>`;
  }

  function addForm() {
    if (!ui.adding) return "";
    const isMeeting = ui.adding === "meeting";
    return `<form id="twAdd" class="panel" style="margin-top:12px">
      <h4>${isMeeting ? "פגישה חדשה" : "משימה חדשה"}</h4>
      <div class="grid2">
        <label class="f"><span>כותרת *</span><input class="field" name="title" required maxlength="140"></label>
        <label class="f"><span>תאריך *</span><input class="field" type="date" name="date" required value="${todayIso()}"></label>
        ${isMeeting ? `<label class="f"><span>שעה</span><input class="field" name="time" dir="ltr" placeholder="10:00"></label>` : ""}
        <label class="f"><span>אחראי</span><select class="field" name="owner"><option>ניהול</option><option>תפעול</option><option>תוכן</option><option>מנחה</option></select></label>
      </div>
      <div class="btns"><button type="submit" class="primary">הוספה</button><button type="button" data-cancel-add>ביטול</button></div>
    </form>`;
  }

  function render() {
    const m = build();
    $("#range").textContent = `${dm(m.today)}–${dm(m.end)}`;
    $("#saveErr").hidden = saveOk;

    const notReady = m.sessions.filter((s) => s.detail.length).length;
    $("#stats").innerHTML =
      stat("הדרכות ב-14 יום", m.sessions.length) +
      stat("הדרכות לא מוכנות", notReady, notReady ? "warn" : "good") +
      stat("משימות באיחור", m.overdue.length, m.overdue.length ? "bad" : "good") +
      stat("התראות קריטיות", m.critical, m.critical ? "bad" : "good", m.critical ? `${m.criticalParts.unmarked} לא סומנו · ${m.criticalParts.soonNotReady} לא מוכנות ב-3 ימים` : "");

    $("#deadlines").innerHTML = m.deadlines.length
      ? `<details class="tw-deadlines"><summary>⏰ ${m.deadlines.length} דדליינים קרובים${m.deadlines.some((d) => d.critical) ? ' <b style="color:var(--red)">· כולל קריטי</b>' : ""}</summary>
          <ul>${m.deadlines.map((d) => `<li ${d.critical ? 'style="color:#991b1b"' : ""}>${esc(d.title)} — עד <span class="num">${dm(d.due)}</span></li>`).join("")}</ul></details>`
      : "";

    const counts = { sessions: m.sessions.length, tasks: m.tasks.length + m.overdue.length, meetings: m.meetings.length };
    $("#tabs").innerHTML = [
      ["sessions", "הדרכות"],
      ["tasks", "משימות"],
      ["meetings", "פגישות"],
      ["all", "הכל"],
    ]
      .map(([id, label]) => `<button role="tab" aria-selected="${ui.tab === id}" class="${ui.tab === id ? "on" : ""}" data-tab="${id}">${label}${id !== "all" ? ` <span class="num tw-count">${counts[id]}</span>` : ""}</button>`)
      .join("");
    $("#addBtns").innerHTML =
      ui.tab === "tasks" ? `<button class="g-mini" data-add="task">+ משימה</button>` : ui.tab === "meetings" ? `<button class="g-mini" data-add="meeting">+ פגישה</button>` : "";

    $("#board").innerHTML =
      addForm() +
      `<div style="margin-top:12px">${
        ui.tab === "all"
          ? grid(m)
          : lane(
              m.days,
              ui.tab === "sessions" ? m.sessions : ui.tab === "tasks" ? m.tasks : m.meetings,
              ui.tab === "tasks" ? m.overdue : [],
              ui.tab === "sessions" ? "אין הדרכות בשבועיים הקרובים" : ui.tab === "tasks" ? "אין משימות עם דדליין" : "אין פגישות",
            )
      }</div>`;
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
