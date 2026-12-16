/*
 * תכל'ס — Ops module (static version of /w/tachles/m/ops in Meta-OS).
 *
 * - Alerts: computed from the shared client/session data (read-only here),
 *   the dashboard's tasks, and the recurring loops below.
 * - Recurring loops: definitions AND monthly checklists are editable here.
 * - Inbox: instructor feedback & requests (demo items + add your own).
 * - New-session requests ("offers"): the ops manager describes a new training (client, days,
 *   dates, details), suggests instructors and sends it. It then shows up in each suggested
 *   instructor's personal area (instructor.html), where they accept / decline / say interested.
 * Ops data lives in its own key with its own backup file. No network calls, no keys.
 */
(function () {
  "use strict";

  const CLIENTS_KEY = "tachles-clients-static-v1"; // shared (Clients / Gantt / Dashboard)
  const TASKS_KEY = "tachles-tasks-static-v1"; // shared (Dashboard)
  const OPS_KEY = "tachles-ops-static-v1";
  const { demoClients, newId } = window.TachlesDemo;

  const OWNER = { ops: "תפעול", admin: "ניהול", content: "תוכן" };
  const DAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳"];
  const RESP = { accept: ["אישר/ה", "c-green"], interest: ["מעוניין/ת", "c-sky"], decline: ["דחה/תה", "op-bad"] };
  const OFFER_ST = { draft: ["טיוטה", "c-slate"], sent: ["נשלח למנחים", "c-amber"], assigned: ["שובץ", "c-green"], closed: ["סגור", "c-slate"] };
  const TYPE = { offer: "בקשות להדרכות חדשות", instructor: "שיבוץ מנחים", gantt: "גאנט", content: "תכנים", loop: "לופים חוזרים", task: "משימות", feedback: "משוב מנחים", client: "לקוחות" };
  const SEV = { critical: { label: "קריטי", color: "#dc2626" }, high: { label: "גבוה", color: "#f97316" }, medium: { label: "בינוני", color: "#fcd34d" } };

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
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const monthEnd = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const dm = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}` : "");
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
  /** Same default loops as Meta-OS settings (editable here). */
  function defaultLoops() {
    return [
      { id: "gefen", title: 'הזנה בגפ"ן — חודש קדימה', dueDay: 15, everyMonths: 1, owner: "ops", critical: true, checklist: ["לוודא תאריכים לחודש הבא מול כל בית ספר", 'להזין הזמנות בגפ"ן', 'לסמן "מעודכן בגפ"ן" בגאנט'] },
      { id: "dates", title: "פנייה חודשית לעדכון תאריכים", dueDay: 5, everyMonths: 1, owner: "ops", critical: false, checklist: ["פנייה לכל רכזת", "עדכון הגאנט", "עדכון זימונים"] },
      { id: "instructor-summary", title: "סיכום חודשי למנחים", dueDay: 28, everyMonths: 1, owner: "ops", critical: true, checklist: ["ספירת מפגשים לכל מנחה", "אישור מול המנחה", "העברה לתשלום"] },
      { id: "collections", title: "סגירת גבייה וחשבוניות", dueDay: 10, everyMonths: 1, owner: "admin", critical: true, checklist: ["הוצאת חשבוניות לפי הגאנט", "מעקב תשלומים פתוחים", "העברה לחשבון המשותף"] },
      { id: "quarterly", title: "דוחות רבעוניים לבתי ספר", dueDay: 25, everyMonths: 3, owner: "ops", critical: true, checklist: ["איסוף נתוני מפגשים", "הפקת דוח", "שליחה לבית הספר"] },
    ];
  }
  /** Invented feedback & requests for trying the inbox. */
  function demoInbox() {
    const t = todayIso();
    return [
      { id: newId(), kind: "feedback", at: new Date().toISOString(), instructor: "דנה פרץ", client: "אולפנת השחר (דמה)", date: addDays(t, -6), rating: 2, issues: ["מקרן לא עבד"], note: "צריך לבדוק ציוד לפני המפגש הבא (דמה)", status: "open" },
      { id: newId(), kind: "feedback", at: new Date().toISOString(), instructor: "נועה כהן", client: "תיכון אורנים (דמה)", date: addDays(t, -1), rating: 5, issues: [], note: "מפגש מצוין, התלמידים ביקשו עוד על השקעות (דמה)", status: "open" },
      { id: newId(), kind: "request", at: new Date().toISOString(), instructor: "אורי שלום", requestKind: "פרטני", note: "בקשה למפגש השלמה לכיתה ח׳3 (דמה)", status: "open" },
    ];
  }
  /** Invented new-session requests (one sent, one draft). */
  function demoOffers() {
    const t = todayIso();
    const reut = clients.find((c) => c.name === "מקיף רעות (דמה)");
    return [
      {
        id: newId(), at: new Date().toISOString(), status: "sent", sentAt: new Date().toISOString(),
        title: "סדנת המשך — שכבת י״א (דמה)", clientId: reut ? reut.id : "", clientName: "מקיף רעות (דמה)", city: "מודיעין",
        days: ["ג׳"], start: addDays(t, 21), time: "08:00–13:00", sessions: 1, details: "יום שיא שני: השקעות וצרכנות (דמה)",
        suggested: ["נועה כהן", "אורי שלום"], responses: { "אורי שלום": { status: "interest", note: "אפשרי אם מתחילים אחרי 9:00", at: new Date().toISOString() } },
      },
      {
        id: newId(), at: new Date().toISOString(), status: "draft",
        title: "יזמות לכיתות ו׳ — לקוח חדש (דמה)", clientId: "", clientName: "יסודי רימון (דמה)", city: "אשדוד",
        days: ["א׳", "ד׳"], start: addDays(t, 35), time: "09:00–10:30", sessions: 6, details: "3 כיתות, מפגש שבועי. צריך מנחה מהדרום (דמה)",
        suggested: ["דנה פרץ"], responses: {},
      },
    ];
  }
  function demoOps() {
    return { loops: defaultLoops(), runs: [], inbox: demoInbox(), offers: demoOffers() };
  }
  function loadOps() {
    const d = readJson(OPS_KEY);
    if (d && Array.isArray(d.loops) && Array.isArray(d.runs) && Array.isArray(d.inbox)) {
      if (d.needsDefaults) {
        // first written by the instructor area (feedback / answers) before this page was opened
        d.loops = d.loops.length ? d.loops : defaultLoops();
        d.offers = Array.isArray(d.offers) && d.offers.length ? d.offers : demoOffers();
        delete d.needsDefaults;
        writeJson(OPS_KEY, d);
      }
      if (!Array.isArray(d.offers)) {
        d.offers = demoOffers(); // older ops data had no offers yet
        writeJson(OPS_KEY, d);
      }
      return d;
    }
    const seed = demoOps();
    writeJson(OPS_KEY, seed);
    return seed;
  }
  function loadClients() {
    const d = readJson(CLIENTS_KEY);
    if (Array.isArray(d)) return d;
    const seed = demoClients();
    writeJson(CLIENTS_KEY, seed);
    return seed;
  }
  /** Tasks belong to the Dashboard; read-only here (not seeded from this page). */
  const loadTasks = () => {
    const d = readJson(TASKS_KEY);
    return Array.isArray(d) ? d : [];
  };

  let ops = null;
  let clients = [];
  let tasks = [];
  let saveOk = true;
  const saveOps = () => {
    saveOk = writeJson(OPS_KEY, ops);
    render();
  };

  // ---------------------------------------------------------------- engines (same rules as Meta-OS)
  function loopInstances(today) {
    const [y, m] = today.slice(0, 7).split("-").map(Number);
    const periods = [0, 1].map((k) => new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7));
    const out = [];
    for (const loop of ops.loops) {
      for (const p of periods) {
        const monthIdx = Number(p.slice(5)) - 1;
        if (loop.everyMonths > 1 && (monthIdx + 1) % loop.everyMonths !== 0) continue;
        const last = Number(monthEnd(p).slice(8));
        const due = `${p}-${pad(Math.min(loop.dueDay, last))}`;
        const run = ops.runs.find((r) => r.loopId === loop.id && r.period === p);
        const done = run ? run.done.filter((x) => loop.checklist.includes(x)) : [];
        const complete = loop.checklist.length > 0 && loop.checklist.every((c) => done.includes(c));
        const state = complete ? "done" : due < today ? "overdue" : daysBetween(today, due) <= 7 ? "due-soon" : "upcoming";
        out.push({ loop, period: p, due, done, complete, state });
      }
    }
    return out.sort((a, b) => a.due.localeCompare(b.due));
  }

  function alerts(today, loops) {
    const out = [];
    const in14 = addDays(today, 14);
    for (const c of clients) {
      for (const s of c.sessions) {
        if (s.status === "cancelled") continue;
        const soon = s.date >= today && s.date <= in14;
        const where = `${c.name} · ${dm(s.date)}${s.time ? " " + s.time : ""}`;
        if (soon && (!c.instructors || !c.instructors.length))
          out.push({ type: "instructor", severity: "critical", owner: "ops", title: "אין מנחה משובץ", detail: where, date: s.date, link: "./clients.html" });
        if (s.status === "planned" && s.date < today && daysBetween(s.date, today) > 3)
          out.push({ type: "gantt", severity: "medium", owner: "ops", title: "מפגש שעבר ולא סומן בוצע/בוטל", detail: where, date: s.date, link: "./gantt.html" });
        if (soon && !s.topic)
          out.push({ type: "content", severity: s.date <= addDays(today, 3) ? "high" : "medium", owner: "content", title: "אין נושא / תוכן למפגש", detail: where, date: s.date, link: "./gantt.html" });
        if (soon && c.activity === "paused" && s.status === "planned")
          out.push({ type: "client", severity: "high", owner: "ops", title: "מפגש מתוכנן ללקוח שהפעילות שלו נעצרה", detail: where, date: s.date, link: "./clients.html" });
      }
    }
    for (const i of loops) {
      if (i.state === "overdue" || (i.state === "due-soon" && i.loop.critical))
        out.push({ type: "loop", severity: i.state === "overdue" ? "critical" : "high", owner: i.loop.owner, title: `${i.state === "overdue" ? "לופ באיחור" : "לופ קריטי השבוע"}: ${i.loop.title}`, detail: `עד ${dm(i.due)} · ${i.done.length}/${i.loop.checklist.length}`, date: i.due });
    }
    for (const o of ops.offers) {
      if (o.status !== "sent") continue;
      const resp = o.responses || {};
      const accepted = Object.keys(resp).filter((n) => resp[n].status === "accept");
      if (accepted.length)
        out.push({ type: "offer", severity: "high", owner: "ops", title: `מנחה אישר/ה — לשבץ: ${o.title}`, detail: `${accepted.join(", ")} · ${o.clientName || ""}`, date: o.start });
      else if (!Object.keys(resp).length && o.sentAt && daysBetween(o.sentAt.slice(0, 10), today) >= 3)
        out.push({ type: "offer", severity: "medium", owner: "ops", title: `אין תשובה מהמנחים כבר ${daysBetween(o.sentAt.slice(0, 10), today)} ימים: ${o.title}`, detail: (o.suggested || []).join(", "), date: o.start });
    }
    const ownerOf = { "תפעול": "ops", "ניהול": "admin", "תוכן": "content" };
    for (const t of tasks) {
      if (t.kind === "task" && !t.done && t.date < today)
        out.push({ type: "task", severity: "high", owner: ownerOf[t.owner] || "ops", title: `משימה באיחור: ${t.title}`, detail: `${t.owner || ""} · היה עד ${dm(t.date)}`, date: t.date, link: "./dashboard.html" });
    }
    for (const f of ops.inbox) {
      if (f.kind === "feedback" && f.status === "open" && (f.issues.length || f.rating <= 2 || f.note))
        out.push({ type: "feedback", severity: f.rating <= 2 ? "high" : "medium", owner: "ops", title: `משוב מנחה: ${f.instructor}${f.client ? " · " + f.client : ""}`, detail: [f.issues.join(", "), f.note].filter(Boolean).join(" — "), date: f.date });
    }
    const order = { critical: 0, high: 1, medium: 2 };
    return out.sort((a, b) => order[a.severity] - order[b.severity] || (a.date || "").localeCompare(b.date || ""));
  }

  // ---------------------------------------------------------------- UI pieces
  const ui = { openFolds: new Set(["ops", "offers"]), editLoop: null, addInbox: false, editOffer: null };

  function fold(id, title, count, tone, body) {
    const badge = tone === "bad" ? "background:#fef2f2;color:#b91c1c" : tone === "warn" ? "background:#fffbeb;color:#92400e" : "background:var(--slate-soft);color:var(--slate)";
    return `<details class="card op-fold" data-fold="${id}" ${ui.openFolds.has(id) ? "open" : ""}>
      <summary><span class="op-ft">${title}</span>${count != null ? `<span class="chip num" style="${badge}">${count}</span>` : ""}<span class="op-caret">▼</span></summary>
      <div class="op-body">${body}</div></details>`;
  }

  function alertGroups(list) {
    if (!list.length) return `<p class="muted small" style="margin:0">אין התראות פתוחות ✓</p>`;
    const groups = new Map();
    list.forEach((a) => groups.set(a.type, (groups.get(a.type) || []).concat([a])));
    return [...groups.entries()]
      .map(([type, items], gi) => {
        const crit = items.filter((a) => a.severity === "critical").length;
        return `<details class="op-group" ${gi === 0 ? "open" : ""}><summary><b>${TYPE[type]}</b> <span class="chip c-slate num">${items.length}</span>${
          crit ? ` <span class="chip num" style="background:#fef2f2;color:#b91c1c">${crit} קריטי</span>` : ""
        }</summary><ul class="op-alerts">${items
          .map(
            (a) => `<li><span class="op-sev" style="background:${SEV[a.severity].color}" title="${SEV[a.severity].label}"></span>
              <div class="flex1"><div>${a.link ? `<a href="${a.link}">${esc(a.title)}</a>` : esc(a.title)}</div><div class="small muted">${esc(a.detail)}</div></div>
              <span class="small muted">${OWNER[a.owner]}</span></li>`,
          )
          .join("")}</ul></details>`;
      })
      .join("");
  }

  const STATE = {
    done: ["בוצע", "c-green"],
    overdue: ["באיחור", "op-bad"],
    "due-soon": ["השבוע", "c-amber"],
    upcoming: ["בהמשך", "c-slate"],
  };
  function loopsHtml(loops) {
    const cards = loops
      .map((i) => {
        const [label, cls] = STATE[i.state];
        const key = `${i.loop.id}|${i.period}`;
        return `<details class="op-loop ${i.state === "overdue" ? "op-loop-late" : ""}" ${i.state === "overdue" ? "open" : ""}>
          <summary><span class="flex1" style="font-weight:500">${esc(i.loop.title)}${i.loop.critical ? ' <span title="קריטי" style="color:#dc2626">●</span>' : ""}</span>
            <span class="small num">עד ${dm(i.due)}</span><span class="chip ${cls} num">${label} · ${i.done.length}/${i.loop.checklist.length}</span></summary>
          <div class="op-loop-body">${
            i.loop.checklist.length
              ? i.loop.checklist
                  .map(
                    (item, idx) =>
                      `<label class="op-check"><input type="checkbox" data-run="${esc(key)}" data-idx="${idx}" ${i.done.includes(item) ? "checked" : ""}><span class="${i.done.includes(item) ? "op-struck" : ""}">${esc(item)}</span></label>`,
                  )
                  .join("")
              : '<p class="small muted" style="margin:0">אין פריטים ברשימה.</p>'
          }<div class="small muted" style="margin-top:6px">${OWNER[i.loop.owner]} · ${i.loop.everyMonths === 1 ? "כל חודש" : `כל ${i.loop.everyMonths} חודשים`} · <button class="linkbtn" data-edit-loop="${esc(i.loop.id)}">עריכת הלופ</button></div></div></details>`;
      })
      .join("");
    return `<div class="op-grid">${cards || '<p class="muted small">אין לופים מוגדרים.</p>'}</div>
      <div class="btns"><button class="g-mini" data-new-loop>+ לופ חדש</button></div>${loopForm()}`;
  }

  function loopForm() {
    if (!ui.editLoop) return "";
    const l = ui.editLoop === "new" ? { id: "", title: "", dueDay: 1, everyMonths: 1, owner: "ops", critical: false, checklist: [] } : ops.loops.find((x) => x.id === ui.editLoop);
    if (!l) return "";
    return `<form id="loopForm" class="panel" style="margin-top:12px">
      <h4>${l.id ? "עריכת לופ" : "לופ חדש"}</h4>
      <div class="grid2">
        <label class="f"><span>שם הלופ *</span><input class="field" name="title" required maxlength="120" value="${esc(l.title)}"></label>
        <label class="f"><span>יום יעד בחודש (1–31)</span><input class="field" type="number" min="1" max="31" name="dueDay" value="${esc(l.dueDay)}"></label>
        <label class="f"><span>תדירות</span><select class="field" name="everyMonths">${[1, 2, 3, 6, 12]
          .map((n) => `<option value="${n}" ${n === l.everyMonths ? "selected" : ""}>${n === 1 ? "כל חודש" : `כל ${n} חודשים`}</option>`)
          .join("")}</select></label>
        <label class="f"><span>אחראי</span><select class="field" name="owner">${Object.keys(OWNER)
          .map((k) => `<option value="${k}" ${k === l.owner ? "selected" : ""}>${OWNER[k]}</option>`)
          .join("")}</select></label>
      </div>
      <label class="op-check" style="margin-top:8px"><input type="checkbox" name="critical" ${l.critical ? "checked" : ""}> קריטי (התראה כבר בשבוע של היעד)</label>
      <label class="f" style="margin-top:8px"><span>רשימת בדיקה — שורה לכל פריט</span><textarea class="field" name="checklist" rows="4">${esc(l.checklist.join("\n"))}</textarea></label>
      <div class="btns"><button type="submit" class="primary">שמירה</button><button type="button" data-cancel-loop>ביטול</button>${
        l.id ? `<button type="button" class="danger" data-del-loop="${esc(l.id)}" style="margin-inline-start:auto">מחיקת הלופ</button>` : ""
      }</div>
    </form>`;
  }

  function inboxHtml() {
    const open = ops.inbox.filter((x) => x.status === "open");
    const list = open.length
      ? `<ul class="op-inbox">${open
          .map((x) =>
            x.kind === "feedback"
              ? `<li><span class="num" style="color:#d97706;flex-shrink:0">${"★".repeat(Math.max(1, Math.min(5, x.rating)))}</span>
                  <div class="flex1"><div style="font-weight:500">${esc(x.instructor)}${x.client ? " · " + esc(x.client) : ""}${x.number ? " · מפגש " + esc(x.number) : ""}${x.date ? " · " + dm(x.date) : ""}</div>
                  <div class="small muted">${esc([x.issues.join(", "), x.note].filter(Boolean).join(" — ") || "ללא הערות")}</div></div>
                  <button class="g-mini" data-handled="${esc(x.id)}">סמן כטופל</button></li>`
              : x.kind === "weekly"
              ? `<li><span class="chip c-slate" style="flex-shrink:0">סיכום שבוע ${dm(x.week)}</span>
                  <div class="flex1"><div style="font-weight:500">${esc(x.instructor)}</div><div class="small muted">${esc(x.note)}</div></div>
                  <button class="g-mini" data-handled="${esc(x.id)}">סמן כטופל</button></li>`
              : `<li><span class="chip c-sky" style="flex-shrink:0">בקשה · ${esc(x.requestKind || "כללי")}</span>
                  <div class="flex1"><div style="font-weight:500">${esc(x.instructor)}</div><div class="small muted">${esc(x.note)}</div></div>
                  <button class="g-mini" data-handled="${esc(x.id)}">סמן כטופל</button></li>`,
          )
          .join("")}</ul>`
      : `<p class="muted small" style="margin:0">אין פריטים פתוחים.</p>`;
    const handled = ops.inbox.length - open.length;
    return `${list}<div class="btns"><button class="g-mini" data-add-inbox>+ משוב / בקשה</button>${handled ? `<span class="small muted">${handled} טופלו</span>` : ""}</div>${inboxForm()}`;
  }

  function inboxForm() {
    if (!ui.addInbox) return "";
    const names = [...new Set(clients.flatMap((c) => c.instructors || []))].sort((a, b) => a.localeCompare(b, "he"));
    const clientsOpts = clients.map((c) => `<option>${esc(c.name)}</option>`).join("");
    return `<form id="inboxForm" class="panel" style="margin-top:12px"><h4>משוב או בקשה ממנחה</h4>
      <div class="grid2">
        <label class="f"><span>סוג</span><select class="field" name="kind"><option value="feedback">משוב אחרי מפגש</option><option value="request">בקשה (מפגש נוסף וכו׳)</option></select></label>
        <label class="f"><span>מנחה *</span><input class="field" name="instructor" list="insList" required maxlength="60"><datalist id="insList">${names.map((n) => `<option>${esc(n)}</option>`).join("")}</datalist></label>
        <label class="f"><span>לקוח</span><select class="field" name="client"><option value=""></option>${clientsOpts}</select></label>
        <label class="f"><span>דירוג (במשוב)</span><select class="field" name="rating">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${"★".repeat(n)}</option>`).join("")}</select></label>
        <label class="f"><span>תקלות (מופרדות בפסיק)</span><input class="field" name="issues" maxlength="200"></label>
        <label class="f"><span>הערה</span><input class="field" name="note" maxlength="300"></label>
      </div>
      <div class="btns"><button type="submit" class="primary">הוספה</button><button type="button" data-cancel-inbox>ביטול</button></div></form>`;
  }

  const instructorNames = () =>
    [...new Set(clients.flatMap((c) => c.instructors || []).concat(ops.offers.flatMap((o) => o.suggested || [])))].filter(Boolean).sort((a, b) => a.localeCompare(b, "he"));

  function offersHtml() {
    const order = { sent: 0, draft: 1, assigned: 2, closed: 3 };
    const list = ops.offers.slice().sort((a, b) => order[a.status] - order[b.status] || (a.start || "").localeCompare(b.start || ""));
    const cards = list
      .map((o) => {
        const [stLabel, stCls] = OFFER_ST[o.status] || OFFER_ST.draft;
        const resp = o.responses || {};
        const people = (o.suggested || [])
          .map((n) => {
            const r = resp[n];
            const [l, c] = r ? RESP[r.status] : ["טרם ענה/תה", "c-slate"];
            return `<li><b>${esc(n)}</b> <span class="chip ${c}">${l}</span>${r && r.note ? ` <span class="small muted">"${esc(r.note)}"</span>` : ""}${
              o.status === "sent" && r && r.status !== "decline" ? ` <button class="g-mini" data-assign="${esc(o.id)}" data-who="${esc(n)}">שיבוץ</button>` : ""
            }</li>`;
          })
          .join("");
        return `<details class="op-loop" ${o.status === "sent" ? "open" : ""}><summary><span class="flex1" style="font-weight:500">${esc(o.title)}</span>
            <span class="small num">${o.start ? "מ-" + dm(o.start) : ""}</span><span class="chip ${stCls}">${stLabel}${o.assignedTo ? " · " + esc(o.assignedTo) : ""}</span></summary>
          <div class="op-loop-body small">
            <div>${esc([o.clientName, o.city].filter(Boolean).join(" · "))}${o.clientId ? "" : ' <span class="chip c-sky">לקוח חדש</span>'}</div>
            <div>ימים: ${esc((o.days || []).join(", ") || "—")} · ${o.time ? `<bdi dir="ltr">${esc(o.time)}</bdi> · ` : ""}${esc(o.sessions || "?")} מפגשים</div>
            ${o.details ? `<div class="muted" style="margin-top:4px;white-space:pre-wrap">${esc(o.details)}</div>` : ""}
            <ul class="op-offer-people">${people || '<li class="muted">לא הוצעו מנחים</li>'}</ul>
            <div class="btns">${o.status === "draft" ? `<button class="g-mini primary" data-send-offer="${esc(o.id)}">שליחה למנחים</button>` : ""}
              ${o.status === "draft" || o.status === "sent" ? `<button class="g-mini" data-edit-offer="${esc(o.id)}">עריכה</button>` : ""}
              ${o.status === "sent" ? `<button class="g-mini" data-close-offer="${esc(o.id)}">סגירה</button>` : ""}
              <button class="g-mini danger" data-del-offer="${esc(o.id)}" style="margin-inline-start:auto">מחיקה</button></div>
          </div></details>`;
      })
      .join("");
    return `<div class="op-grid">${cards || '<p class="muted small">אין בקשות. לחצו "+ בקשה להדרכה חדשה".</p>'}</div>
      <div class="btns"><button class="g-mini" data-new-offer>+ בקשה להדרכה חדשה</button></div>${offerForm()}
      <p class="small muted" style="margin:8px 0 0">אחרי "שליחה למנחים" הבקשה קופצת באזור האישי של כל מנחה שהוצע (<a href="./instructor.html">אזור מנחה</a>), והמנחה עונה: מאשר/ת, מעוניין/ת או דוחה. "שיבוץ" מוסיף את המנחה לתיק הלקוח (אם הלקוח קיים).</p>`;
  }

  function offerForm() {
    if (!ui.editOffer) return "";
    const o =
      ui.editOffer === "new"
        ? { id: "", title: "", clientId: "", clientName: "", city: "", days: [], start: "", time: "", sessions: 1, details: "", suggested: [] }
        : ops.offers.find((x) => x.id === ui.editOffer);
    if (!o) return "";
    const names = instructorNames();
    return `<form id="offerForm" class="panel" style="margin-top:12px">
      <h4>${o.id ? "עריכת בקשה" : "בקשה להדרכה חדשה"}</h4>
      <div class="grid2">
        <label class="f"><span>כותרת *</span><input class="field" name="title" required maxlength="120" value="${esc(o.title)}" placeholder="למשל: יזמות לכיתות ו׳"></label>
        <label class="f"><span>לקוח קיים</span><select class="field" name="clientId"><option value="">— לקוח חדש (לא ברשימה) —</option>${clients
          .map((c) => `<option value="${esc(c.id)}" ${c.id === o.clientId ? "selected" : ""}>${esc(c.name)}</option>`)
          .join("")}</select></label>
        <label class="f"><span>שם לקוח חדש (אם לא ברשימה)</span><input class="field" name="clientName" maxlength="120" value="${esc(o.clientId ? "" : o.clientName)}"></label>
        <label class="f"><span>עיר</span><input class="field" name="city" maxlength="60" value="${esc(o.city)}"></label>
        <label class="f"><span>תאריך התחלה</span><input class="field" type="date" name="start" value="${esc(o.start)}"></label>
        <label class="f"><span>שעות</span><input class="field" name="time" dir="ltr" placeholder="08:30–10:00" value="${esc(o.time)}"></label>
        <label class="f"><span>מספר מפגשים</span><input class="field" type="number" min="1" name="sessions" value="${esc(o.sessions)}"></label>
      </div>
      <div class="f" style="margin-top:8px"><span class="small" style="font-weight:600">ימים</span><div class="op-days">${DAYS.map(
        (d) => `<label class="op-check"><input type="checkbox" name="day" value="${d}" ${(o.days || []).includes(d) ? "checked" : ""}> ${d}</label>`,
      ).join("")}</div></div>
      <label class="f" style="margin-top:8px"><span>פירוט (כיתות, תוכן, דרישות)</span><textarea class="field" name="details" rows="3">${esc(o.details)}</textarea></label>
      <div class="f" style="margin-top:8px"><span class="small" style="font-weight:600">הצעה לשיוך — מנחים</span><div class="op-days">${names
        .map((n) => `<label class="op-check"><input type="checkbox" name="who" value="${esc(n)}" ${(o.suggested || []).includes(n) ? "checked" : ""}> ${esc(n)}</label>`)
        .join("")}</div>
        <input class="field" name="whoExtra" maxlength="120" placeholder="מנחה נוסף/ת שלא ברשימה (שמות מופרדים בפסיק)" style="margin-top:6px"></div>
      <div class="btns"><button type="submit" class="primary" name="mode" value="send">שמירה ושליחה למנחים</button><button type="submit" name="mode" value="draft">שמירה כטיוטה</button><button type="button" data-cancel-offer>ביטול</button></div>
    </form>`;
  }

  /** Summary of client feedback; the work itself happens in feedback.html. */
  function clientFeedbackHtml(fb) {
    const F = window.TachlesFeedback;
    const fresh = fb.filter((x) => x.status === "new");
    const c = (k) => fb.filter((x) => x.status === k).length;
    return `<div class="small" style="margin-bottom:6px">${Object.keys(F.STATUS)
      .map((k) => `<span class="chip ${F.STATUS[k][1]}" style="margin-inline-end:6px">${F.STATUS[k][0]}: ${c(k)}</span>`)
      .join("")}</div>${
      fresh.length
        ? `<ul class="op-inbox">${fresh
            .map((x) => {
              const a = F.avg(x);
              return `<li><b class="num" style="color:${a != null && a < 3.5 ? "var(--red)" : "inherit"}">${a == null ? "—" : a.toFixed(1)}</b><div class="flex1"><div style="font-weight:500">${esc(x.school)} · ${esc(x.instructor || "")}</div>
                <div class="small muted">${esc(x.general || Object.values(x.notes || {}).filter(Boolean)[0] || "")}</div></div></li>`;
            })
            .join("")}</ul>`
        : '<p class="small muted" style="margin:0">אין משובים חדשים ✓</p>'
    }<div class="btns"><a class="btn primary" href="./feedback.html">לאזור המשובים — הפקת לקחים ושליחה למנחה ←</a></div>`;
  }

  function tasksByOwnerHtml(today) {
    const open = tasks.filter((t) => !t.done);
    if (!open.length) return `<p class="muted small" style="margin:0">אין משימות או פגישות פתוחות. מוסיפים אותן ב<a href="./dashboard.html">שבועיים קדימה</a>.</p>`;
    const owners = [...new Set(open.map((t) => t.owner || "ללא אחראי"))];
    return `<div class="op-grid">${owners
      .map((o) => {
        const list = open.filter((t) => (t.owner || "ללא אחראי") === o).sort((a, b) => a.date.localeCompare(b.date));
        const late = list.filter((t) => t.kind === "task" && t.date < today).length;
        return `<details class="op-loop"><summary><span class="flex1" style="font-weight:500">${esc(o)}</span>${
          late ? `<span class="chip op-bad num">${late} באיחור</span>` : ""
        }<span class="chip c-slate num">${list.length}</span></summary><ul class="op-inbox">${list
          .map((t) => `<li><span class="flex1 ellipsis">${t.kind === "meeting" ? "📅 " : ""}${esc(t.title)}</span><span class="small muted num">${dm(t.date)}</span></li>`)
          .join("")}</ul></details>`;
      })
      .join("")}</div><p class="small muted" style="margin:8px 0 0">עריכה והוספה — ב<a href="./dashboard.html">שבועיים קדימה</a>.</p>`;
  }

  function stat(label, value, tone) {
    const color = tone === "bad" ? "var(--red)" : tone === "warn" ? "var(--amber)" : tone === "good" ? "var(--green)" : "inherit";
    return `<div class="panel"><div class="small muted">${label}</div><div class="num" style="font-size:26px;font-weight:700;color:${color}">${value}</div></div>`;
  }

  // ---------------------------------------------------------------- render
  function render() {
    const today = todayIso();
    const loops = loopInstances(today);
    const all = alerts(today, loops);
    const opsA = all.filter((a) => a.owner === "ops");
    const contentA = all.filter((a) => a.owner === "content");
    const adminA = all.filter((a) => a.owner === "admin");
    const inboxOpen = ops.inbox.filter((x) => x.status === "open").length;
    const lateLoops = loops.filter((l) => l.state === "overdue").length;
    const offersOpen = ops.offers.filter((o) => o.status === "sent" || o.status === "draft").length;

    $("#saveErr").hidden = saveOk;
    $("#stats").innerHTML =
      stat("לטיפול תפעול", opsA.length, opsA.some((a) => a.severity === "critical") ? "bad" : undefined) +
      stat("תוכן", contentA.length) +
      stat("לופים באיחור", lateLoops, lateLoops ? "bad" : "good") +
      stat("מהמנחים (פתוח)", inboxOpen, inboxOpen ? "warn" : undefined) +
      stat("בקשות להדרכות חדשות", offersOpen, offersOpen ? "warn" : undefined);

    $("#folds").innerHTML =
      fold("ops", "התראות — תפעול", opsA.length, opsA.some((a) => a.severity === "critical") ? "bad" : undefined, alertGroups(opsA)) +
      fold("offers", "בקשות להדרכות חדשות ושיוך מנחים", offersOpen, offersOpen ? "warn" : undefined, offersHtml()) +
      fold("content", "התראות — תוכן ומוכנות", contentA.length, contentA.some((a) => a.severity !== "medium") ? "warn" : undefined, alertGroups(contentA)) +
      (adminA.length ? fold("admin", "לידיעת הניהול", adminA.length, undefined, alertGroups(adminA)) : "") +
      fold("loops", "לופים חוזרים", loops.length, lateLoops ? "bad" : undefined, loopsHtml(loops)) +
      fold("inbox", "מהמנחים — משובים ובקשות", inboxOpen, inboxOpen ? "warn" : undefined, inboxHtml()) +
      (window.TachlesFeedback
        ? (() => {
            const fb = window.TachlesFeedback.load(clients).items;
            const n = fb.filter((x) => x.status === "new").length;
            return fold("clientFb", "משובים מלקוחות", n, n ? "warn" : undefined, clientFeedbackHtml(fb));
          })()
        : "") +
      fold("tasks", "משימות לפי אחראי", tasks.filter((t) => !t.done).length, undefined, tasksByOwnerHtml(today));
  }

  // ---------------------------------------------------------------- backup
  function exportOps() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(ops, null, 2)], { type: "application/json" }));
    a.download = `tachles-ops_${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importOps(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(String(r.result));
        const okLoops = Array.isArray(d.loops) && d.loops.every((l) => l && typeof l.title === "string" && Array.isArray(l.checklist));
        if (!okLoops || !Array.isArray(d.runs) || !Array.isArray(d.inbox) || (d.offers !== undefined && !Array.isArray(d.offers))) throw new Error("format");
        if (!d.offers) d.offers = [];
        if (!confirm(`לייבא נתוני תפעול (${d.loops.length} לופים, ${d.inbox.length} פריטים מהמנחים)? הנתונים הנוכחיים בדפדפן הזה יוחלפו.`)) return;
        ops = d;
        saveOps();
      } catch (e) {
        alert("הקובץ לא תקין — צריך קובץ שיוצא מעמוד התפעול (ייצוא תפעול).");
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- events
  document.addEventListener(
    "toggle",
    (e) => {
      const d = e.target.closest && e.target.closest("details[data-fold]");
      if (d && e.target === d) d.open ? ui.openFolds.add(d.dataset.fold) : ui.openFolds.delete(d.dataset.fold);
    },
    true,
  );

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.run) {
      const [loopId, period] = t.dataset.run.split("|");
      const loop = ops.loops.find((l) => l.id === loopId);
      if (!loop) return;
      const item = loop.checklist[Number(t.dataset.idx)];
      let run = ops.runs.find((r) => r.loopId === loopId && r.period === period);
      if (!run) ops.runs.push((run = { loopId, period, done: [] }));
      run.done = t.checked ? [...new Set(run.done.concat([item]))] : run.done.filter((x) => x !== item);
      return saveOps();
    }
    if (t.id === "importOps" && t.files[0]) {
      importOps(t.files[0]);
      t.value = "";
    }
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.newLoop !== undefined) return (ui.editLoop = "new"), ui.openFolds.add("loops"), render();
    if (d.editLoop) return (ui.editLoop = d.editLoop), ui.openFolds.add("loops"), render();
    if (d.cancelLoop !== undefined) return (ui.editLoop = null), render();
    if (d.delLoop) {
      if (!confirm("למחוק את הלופ? הרשימות שסומנו בו יימחקו גם הן.")) return;
      ops.loops = ops.loops.filter((l) => l.id !== d.delLoop);
      ops.runs = ops.runs.filter((r) => r.loopId !== d.delLoop);
      ui.editLoop = null;
      return saveOps();
    }
    if (d.addInbox !== undefined) return (ui.addInbox = true), ui.openFolds.add("inbox"), render();
    if (d.cancelInbox !== undefined) return (ui.addInbox = false), render();
    if (d.handled) {
      ops.inbox = ops.inbox.map((x) => (x.id === d.handled ? Object.assign({}, x, { status: "handled" }) : x));
      return saveOps();
    }
    if (d.newOffer !== undefined) return (ui.editOffer = "new"), ui.openFolds.add("offers"), render();
    if (d.editOffer) return (ui.editOffer = d.editOffer), ui.openFolds.add("offers"), render();
    if (d.cancelOffer !== undefined) return (ui.editOffer = null), render();
    const setOffer = (id, patch) => (ops.offers = ops.offers.map((o) => (o.id === id ? Object.assign({}, o, patch) : o)));
    if (d.sendOffer) {
      const o = ops.offers.find((x) => x.id === d.sendOffer);
      if (o && !(o.suggested || []).length) return alert("קודם בוחרים לפחות מנחה אחד (עריכה).");
      setOffer(d.sendOffer, { status: "sent", sentAt: new Date().toISOString() });
      return saveOps();
    }
    if (d.closeOffer) {
      if (!confirm("לסגור את הבקשה? היא תיעלם מהאזור של המנחים.")) return;
      setOffer(d.closeOffer, { status: "closed" });
      return saveOps();
    }
    if (d.delOffer) {
      if (!confirm("למחוק את הבקשה?")) return;
      ops.offers = ops.offers.filter((o) => o.id !== d.delOffer);
      return saveOps();
    }
    if (d.assign) {
      const o = ops.offers.find((x) => x.id === d.assign);
      if (!o) return;
      const c = o.clientId ? clients.find((x) => x.id === o.clientId) : null;
      if (!confirm(`לשבץ את ${d.who} ל"${o.title}"?${c ? `\nהמנחה יתווסף גם לתיק הלקוח "${c.name}".` : "\n(לקוח חדש — אחרי פתיחת תיק לקוח מוסיפים את המנחה שם.)"}`)) return;
      if (c && !(c.instructors || []).includes(d.who)) {
        clients = clients.map((x) => (x.id === c.id ? Object.assign({}, x, { instructors: (x.instructors || []).concat([d.who]), updatedAt: new Date().toISOString() }) : x));
        writeJson(CLIENTS_KEY, clients);
      }
      setOffer(o.id, { status: "assigned", assignedTo: d.who });
      return saveOps();
    }
    if (b.id === "exportOps") return exportOps();
    if (b.id === "resetOps") {
      if (!confirm("להחזיר את נתוני התפעול לברירת המחדל (לופים, סימונים ופריטים מהמנחים)? מומלץ לייצא קודם.")) return;
      ops = demoOps();
      ui.editLoop = null;
      return saveOps();
    }
  });

  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (f.id === "loopForm") {
      e.preventDefault();
      const title = f.elements.title.value.trim();
      if (!title) return;
      const data = {
        title,
        dueDay: Math.min(31, Math.max(1, Number(f.elements.dueDay.value) || 1)),
        everyMonths: Number(f.elements.everyMonths.value) || 1,
        owner: f.elements.owner.value,
        critical: f.elements.critical.checked,
        checklist: f.elements.checklist.value.split("\n").map((s) => s.trim()).filter(Boolean),
      };
      if (ui.editLoop === "new") ops.loops.push(Object.assign({ id: newId() }, data));
      else ops.loops = ops.loops.map((l) => (l.id === ui.editLoop ? Object.assign({}, l, data) : l));
      ui.editLoop = null;
      return saveOps();
    }
    if (f.id === "offerForm") {
      e.preventDefault();
      const title = f.elements.title.value.trim();
      if (!title) return;
      const mode = (e.submitter && e.submitter.value) || "draft";
      const clientId = f.elements.clientId.value;
      const c = clients.find((x) => x.id === clientId);
      const suggested = [...new Set([...f.querySelectorAll('[name="who"]:checked')].map((x) => x.value).concat(f.elements.whoExtra.value.split(",").map((x) => x.trim()).filter(Boolean)))];
      if (mode === "send" && !suggested.length) return alert("כדי לשלוח צריך לבחור לפחות מנחה אחד.");
      const data = {
        title,
        clientId: c ? c.id : "",
        clientName: c ? c.name : f.elements.clientName.value.trim(),
        city: f.elements.city.value.trim() || (c && c.city) || "",
        start: f.elements.start.value,
        time: f.elements.time.value.trim(),
        sessions: Math.max(1, Number(f.elements.sessions.value) || 1),
        days: [...f.querySelectorAll('[name="day"]:checked')].map((x) => x.value),
        details: f.elements.details.value.trim(),
        suggested,
      };
      if (mode === "send") Object.assign(data, { status: "sent", sentAt: new Date().toISOString() });
      if (ui.editOffer === "new") ops.offers.push(Object.assign({ id: newId(), at: new Date().toISOString(), status: "draft", responses: {} }, data));
      else ops.offers = ops.offers.map((o) => (o.id === ui.editOffer ? Object.assign({}, o, data) : o));
      ui.editOffer = null;
      return saveOps();
    }
    if (f.id === "inboxForm") {
      e.preventDefault();
      const instructor = f.elements.instructor.value.trim();
      if (!instructor) return;
      const kind = f.elements.kind.value;
      const base = { id: newId(), kind, at: new Date().toISOString(), instructor, status: "open", note: f.elements.note.value.trim() };
      ops.inbox.push(
        kind === "feedback"
          ? Object.assign(base, { client: f.elements.client.value, date: todayIso(), rating: Number(f.elements.rating.value), issues: f.elements.issues.value.split(",").map((s) => s.trim()).filter(Boolean) })
          : Object.assign(base, { requestKind: "כללי", client: f.elements.client.value }),
      );
      ui.addInbox = false;
      return saveOps();
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key === CLIENTS_KEY) clients = loadClients();
    if (e.key === TASKS_KEY) tasks = loadTasks();
    if (e.key === OPS_KEY) ops = loadOps();
    if ([CLIENTS_KEY, TASKS_KEY, OPS_KEY].includes(e.key)) render();
  });

  // ---------------------------------------------------------------- start
  clients = loadClients();
  ops = loadOps();
  tasks = loadTasks();
  render();
})();
