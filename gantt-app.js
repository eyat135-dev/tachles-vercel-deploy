/*
 * תכל'ס — Gantt module (static version).
 * Shows every session of every client by month, like the Gantt sheet.
 * Uses the SAME browser storage as the Clients area (clients.html): a session
 * changed here is changed in the client file too. No network calls, no keys.
 */
(function () {
  "use strict";

  const KEY = "tachles-clients-static-v1"; // shared with clients-app.js
  const OPS_KEY = "tachles-ops-static-v1"; // instructor feedback per session (read-only here)
  const ROLL_DAYS = 28; // rolling view = 4 weeks from the start of the current week
  const { demoClients, newId } = window.TachlesDemo;

  const STATUS = {
    planned: { label: "מתוכנן", cls: "s-planned" },
    done: { label: "בוצע", cls: "s-done" },
    cancelled: { label: "בוטל", cls: "s-cancelled" },
  };
  const WD = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
  const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

  // ---------------------------------------------------------------- helpers
  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const pad = (n) => String(n).padStart(2, "0");
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const addDaysIso = (iso, n) => {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const weekday = (iso) => WD[new Date(iso + "T00:00:00Z").getUTCDay()];
  const dm = (iso) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const weekStart = (iso) => addDaysIso(iso, -new Date(iso + "T00:00:00Z").getUTCDay());
  /** Feedback items from instructors, keyed by session id (written in instructor.html). */
  function feedbackBySession() {
    const map = {};
    try {
      const ops = JSON.parse(localStorage.getItem(OPS_KEY) || "null");
      (ops && Array.isArray(ops.inbox) ? ops.inbox : []).forEach((x) => {
        if (x.kind === "feedback" && x.sessionId) (map[x.sessionId] = map[x.sessionId] || []).push(x);
      });
    } catch (e) {
      /* no feedback */
    }
    return map;
  }

  // ---------------------------------------------------------------- storage (shared with Clients)
  let clients = [];
  let storageOk = true;

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (Array.isArray(data)) return data;
      }
    } catch (e) {
      /* fall back to demo */
    }
    const seed = demoClients();
    save(seed);
    return seed;
  }
  function save(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
      storageOk = true;
    } catch (e) {
      storageOk = false;
    }
  }
  /** Change one session inside its client file, then save + redraw. */
  function updateSession(clientId, sessionId, patch) {
    const stamp = new Date().toISOString();
    clients = clients.map((c) =>
      c.id !== clientId ? c : Object.assign({}, c, { updatedAt: stamp, sessions: c.sessions.map((s) => (s.id === sessionId ? Object.assign({}, s, patch) : s)) }),
    );
    save(clients);
    render();
  }
  function addSession(clientId, session) {
    const stamp = new Date().toISOString();
    clients = clients.map((c) => (c.id !== clientId ? c : Object.assign({}, c, { updatedAt: stamp, sessions: c.sessions.concat([session]) })));
    save(clients);
    render();
  }
  function removeSession(clientId, sessionId) {
    clients = clients.map((c) => (c.id !== clientId ? c : Object.assign({}, c, { updatedAt: new Date().toISOString(), sessions: c.sessions.filter((s) => s.id !== sessionId) })));
    save(clients);
    render();
  }

  // ---------------------------------------------------------------- rows
  /** One row per session, with its client's details (the Gantt sheet's shape). */
  function allRows() {
    // first non-cancelled session of every client → "first session" / "new client" highlight
    const first = {};
    clients.forEach((c) => {
      const f = c.sessions.filter((s) => s.status !== "cancelled" && s.date).sort((a, b) => a.date.localeCompare(b.date))[0];
      if (f) first[c.id] = f.id;
    });
    return clients
      .flatMap((c) =>
        c.sessions.map((s) => ({
          isFirst: first[c.id] === s.id,
          isNew: c.activity === "not-started",
          key: c.id + "|" + s.id,
          clientId: c.id,
          sessionId: s.id,
          date: s.date,
          time: s.time || "",
          number: s.number,
          topic: s.topic || "",
          status: s.status,
          client: c.name,
          city: c.city || "",
          program: c.program || "",
          audience: c.audience || "",
          instructors: c.instructors || [],
        })),
      )
      .filter((r) => r.date)
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.client.localeCompare(b.client, "he"));
  }

  // ---------------------------------------------------------------- UI state
  const now = new Date();
  const ui = { month: `${now.getFullYear()}-${pad(now.getMonth() + 1)}`, view: "month", rollStart: weekStart(todayIso()), q: "", instructor: "all", status: "all", edit: null, adding: false };
  try {
    if (sessionStorage.getItem("tachles-gantt-view") === "rolling") ui.view = "rolling";
  } catch (e) {
    /* ignore */
  }

  const monthLabel = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
  function shiftMonth(ym, n) {
    const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
  }

  /** [from, to] of what is shown: a calendar month, or a moving 4-week window. */
  function range() {
    if (ui.view === "rolling") return [ui.rollStart, addDaysIso(ui.rollStart, ROLL_DAYS - 1)];
    const end = new Date(Date.UTC(Number(ui.month.slice(0, 4)), Number(ui.month.slice(5, 7)), 0)).toISOString().slice(0, 10);
    return [ui.month + "-01", end];
  }
  const inRange = (r) => {
    const [a, b] = range();
    return r.date >= a && r.date <= b;
  };
  const rangeLabel = () => {
    if (ui.view === "month") return monthLabel(ui.month);
    const [a, b] = range();
    return `${dm(a)} – ${dm(b)} · ${a.slice(5, 7) === b.slice(5, 7) ? monthLabel(a.slice(0, 7)) : `${MONTHS[Number(a.slice(5, 7)) - 1]}–${MONTHS[Number(b.slice(5, 7)) - 1]}`}`;
  };

  function visibleRows(rows) {
    const term = ui.q.trim().toLowerCase();
    return rows
      .filter(inRange)
      .filter((r) => ui.status === "all" || r.status === ui.status)
      .filter((r) => ui.instructor === "all" || (ui.instructor === "none" ? !r.instructors.length : r.instructors.includes(ui.instructor)))
      .filter((r) => !term || [r.client, r.city, r.topic, r.program, r.audience].concat(r.instructors).some((x) => String(x).toLowerCase().includes(term)));
  }

  // ---------------------------------------------------------------- render
  function renderAlerts(rows) {
    const today = todayIso();
    const in14 = addDaysIso(today, 14);
    const noInstructor = rows.filter((r) => r.status === "planned" && r.date >= today && r.date <= in14 && !r.instructors.length);
    const unmarked = rows.filter((r) => r.status === "planned" && r.date < today);
    const firsts = rows.filter((r) => r.isFirst && r.status === "planned" && r.date >= today && r.date <= in14);
    const items = [];
    if (firsts.length)
      items.push(
        `<li class="g-alert-new"><b>🆕 ${firsts.length === 1 ? "מפגש ראשון ללקוח" : `${firsts.length} מפגשים ראשונים ללקוחות`}</b> בשבועיים הקרובים: ${firsts
          .map((r) => `<button class="linkbtn" data-edit="${esc(r.key)}">${esc(r.client)} (${dm(r.date)}${r.isNew ? " · לקוח חדש" : ""})</button>`)
          .join(", ")} — לוודא מנחה, כתובת, ציוד ואיש קשר.</li>`,
      );
    if (unmarked.length)
      items.push(
        `<li><b>${unmarked.length}</b> מפגשים שעברו ועדיין מסומנים "מתוכנן" — לסמן בוצע/בוטל. <button class="linkbtn" data-jump-unmarked>הצגה</button></li>`,
      );
    if (noInstructor.length)
      items.push(`<li><b>${noInstructor.length}</b> מפגשים בשבועיים הקרובים בלי מנחה משובץ: ${noInstructor.slice(0, 4).map((r) => `${esc(r.client)} (${dm(r.date)})`).join(", ")}${noInstructor.length > 4 ? "…" : ""}</li>`);
    $("#alerts").innerHTML = items.length
      ? `<div class="panel" style="border-color:#fcd34d;background:#fffbeb"><h4 style="color:var(--amber)">דורש תשומת לב</h4><ul style="margin:0;padding-inline-start:18px;font-size:14px">${items.join("")}</ul></div>`
      : `<div class="panel small muted">אין התראות פתוחות ✓</div>`;
  }

  function renderSummary(monthRows) {
    const c = (s) => monthRows.filter((r) => r.status === s).length;
    const cell = (label, v, tone) => `<div class="sum" style="cursor:default"><span class="l">${label}</span><span class="v num" ${tone ? `style="color:${tone}"` : ""}>${v}</span></div>`;
    $("#summary").innerHTML =
      cell(ui.view === "rolling" ? "מפגשים בטווח" : "מפגשים בחודש", monthRows.length) +
      cell("בוצעו", c("done"), "var(--green)") +
      cell("מתוכננים", c("planned")) +
      cell("בוטלו", c("cancelled"), "var(--red)") +
      cell(ui.view === "rolling" ? "לקוחות בטווח" : "לקוחות פעילים בחודש", new Set(monthRows.filter((r) => r.status !== "cancelled").map((r) => r.clientId)).size) +
      cell("🆕 מפגשים ראשונים", monthRows.filter((r) => r.isFirst && r.status !== "cancelled").length, "#0f766e");
  }

  function renderFilters(rows) {
    const names = [...new Set(rows.flatMap((r) => r.instructors))].sort((a, b) => a.localeCompare(b, "he"));
    $("#fIns").innerHTML =
      `<option value="all">כל המנחים</option><option value="none">בלי מנחה</option>` + names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
    $("#fIns").value = names.includes(ui.instructor) || ui.instructor === "none" ? ui.instructor : "all";
    $("#fSt").value = ui.status;
    $("#monthLabel").textContent = rangeLabel();
    $("#viewSel").innerHTML = [
      ["month", "חודש רגיל"],
      ["rolling", "בתנועה (4 שבועות)"],
    ]
      .map(([k, l]) => `<button class="${ui.view === k ? "on" : ""}" data-view="${k}">${l}</button>`)
      .join("");
    $("#prevM").setAttribute("aria-label", ui.view === "rolling" ? "שבוע אחורה" : "החודש הקודם");
    $("#nextM").setAttribute("aria-label", ui.view === "rolling" ? "שבוע קדימה" : "החודש הבא");
    $("#thisM").textContent = ui.view === "rolling" ? "מהשבוע הנוכחי" : "החודש";
    $("#saveErr").hidden = storageOk;
  }

  function rowHtml(r, today, fb) {
    const isToday = r.date === today;
    const late = r.status === "planned" && r.date < today;
    const f = fb[r.sessionId];
    const firstBadge = r.isFirst ? `<span class="g-new">🆕 ${r.isNew ? "לקוח חדש · " : ""}מפגש ראשון</span>` : "";
    return `<tr class="${isToday ? "g-today" : ""} ${r.isFirst ? "g-first" : ""}" data-row="${esc(r.key)}">
      <td class="num nowrap">${dm(r.date)} <span class="muted small">${weekday(r.date)}</span></td>
      <td><div class="ellipsis g-client">${esc(r.client)}</div>${firstBadge}<div class="small muted ellipsis">${esc([r.city, r.audience].filter(Boolean).join(" · "))}</div></td>
      <td class="nowrap num" dir="ltr" style="text-align:right">${esc(r.time) || "—"}</td>
      <td class="num" style="text-align:center">${r.number != null ? esc(r.number) : "—"}</td>
      <td><div class="ellipsis">${esc(r.topic) || '<span class="muted">—</span>'}</div></td>
      <td>${r.instructors.length ? esc(r.instructors.join(", ")) : '<span class="chip c-amber">לא שובץ</span>'}</td>
      <td class="nowrap"><span class="${STATUS[r.status].cls}">${STATUS[r.status].label}</span>${late ? ' <span class="chip c-amber" title="עבר ולא סומן">לסמן</span>' : ""}${
        f ? ` <span class="chip c-sky" title="משוב מהמנחה">💬 ${"★".repeat(Math.max(1, Math.min(5, f[f.length - 1].rating || 0)))}</span>` : ""
      }</td>
      <td class="nowrap"><button class="g-mini" data-edit="${esc(r.key)}">עריכה</button></td>
    </tr>`;
  }

  function renderTable() {
    const today = todayIso();
    const shown = visibleRows(allRows());
    $("#shownCount").textContent = `${shown.length} מפגשים מוצגים`;
    if (!shown.length) {
      $("#table").innerHTML = `<div class="card empty">אין מפגשים ${ui.view === "rolling" ? "בטווח הזה" : "בחודש הזה"} לפי הסינון.</div>`;
      return;
    }
    // group by week (Sunday start) like the sheet's weekly blocks
    const weekOf = weekStart;
    const fb = feedbackBySession();
    let html = "";
    let lastWeek = "";
    for (const r of shown) {
      const w = weekOf(r.date);
      if (w !== lastWeek) {
        html += `<tr class="g-week"><td colspan="8">שבוע ${dm(w)} – ${dm(addDaysIso(w, 6))}</td></tr>`;
        lastWeek = w;
      }
      html += rowHtml(r, today, fb);
    }
    $("#table").innerHTML = `<div class="card g-scroll"><table class="g-table">
      <thead><tr><th>תאריך</th><th>לקוח</th><th>שעות</th><th>מפגש</th><th>נושא</th><th>מנחים</th><th>סטטוס</th><th></th></tr></thead>
      <tbody>${html}</tbody></table></div>`;
  }

  // ---------------------------------------------------------------- editor (drawer)
  const field = (label, control) => `<label class="f"><span>${label}</span>${control}</label>`;
  const statusOptions = (v) => Object.keys(STATUS).map((k) => `<option value="${k}" ${k === v ? "selected" : ""}>${STATUS[k].label}</option>`).join("");

  function renderDrawer() {
    const host = $("#drawerHost");
    if (!ui.edit && !ui.adding) {
      host.innerHTML = "";
      document.body.style.overflow = "";
      return;
    }
    let body;
    if (ui.adding) {
      const opts = clients
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, "he"))
        .map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
        .join("");
      body = `<form id="gform" data-mode="add">
        <header style="padding-inline-end:28px"><div class="small muted">גאנט</div><h3>מפגש חדש</h3></header>
        <div class="stack" style="margin-top:14px"><section class="panel"><div class="grid2">
          ${field("לקוח *", `<select class="field" name="clientId" required>${opts}</select>`)}
          ${field("תאריך *", `<input class="field" type="date" name="date" required value="${esc(ui.view === "rolling" || ui.month === todayIso().slice(0, 7) ? todayIso() : ui.month + "-01")}">`)}
          ${field("שעות", `<input class="field" name="time" dir="ltr" placeholder="08:30–10:00">`)}
          ${field("מספר מפגש", `<input class="field" type="number" min="1" name="number">`)}
          ${field("נושא", `<input class="field" name="topic">`)}
          ${field("סטטוס", `<select class="field" name="status">${statusOptions("planned")}</select>`)}
        </div></section>
        <p class="small muted">המפגש יתווסף גם לתיק הלקוח.</p></div>
        <div class="sticky-save"><button type="submit" class="primary">הוספה</button><button type="button" data-close>ביטול</button></div>
      </form>`;
    } else {
      const r = allRows().find((x) => x.key === ui.edit);
      if (!r) {
        ui.edit = null;
        return renderDrawer();
      }
      body = `<form id="gform" data-mode="edit">
        <header style="padding-inline-end:28px"><div class="small muted">גאנט · עריכת מפגש</div><h3>${esc(r.client)}</h3>
          <div class="muted" style="font-size:14px">${esc([r.program, r.audience].filter(Boolean).join(" · "))}</div>
          <div class="btns"><a class="btn" href="./clients.html">פתיחת אזור הלקוחות ←</a></div></header>
        <div class="stack" style="margin-top:14px">
          <section class="panel"><h4>סימון מהיר</h4><div class="pick">${Object.keys(STATUS)
            .map((k) => `<button type="button" class="${k === r.status ? "sel c-slate" : ""}" data-quick="${k}">${STATUS[k].label}</button>`)
            .join("")}</div></section>
          <section class="panel"><div class="grid2">
            ${field("תאריך", `<input class="field" type="date" name="date" required value="${esc(r.date)}">`)}
            ${field("שעות", `<input class="field" name="time" dir="ltr" placeholder="08:30–10:00" value="${esc(r.time)}">`)}
            ${field("מספר מפגש", `<input class="field" type="number" min="1" name="number" value="${r.number != null ? esc(r.number) : ""}">`)}
            ${field("סטטוס", `<select class="field" name="status">${statusOptions(r.status)}</select>`)}
          </div>
          <div style="margin-top:12px">${field("נושא", `<input class="field" name="topic" value="${esc(r.topic)}">`)}</div></section>
          <section class="panel small muted">מנחים: ${r.instructors.length ? esc(r.instructors.join(", ")) : "לא שובץ מנחה"} · המנחים נקבעים בתיק הלקוח.</section>
          ${r.isFirst ? `<section class="panel g-first-panel">🆕 <b>${r.isNew ? "לקוח חדש — " : ""}המפגש הראשון של הלקוח.</b> לוודא: מנחה משובץ, כתובת ושעות, ציוד, איש קשר, סילבוס.</section>` : ""}
          ${(feedbackBySession()[r.sessionId] || [])
            .map((f) => `<section class="panel"><h4>💬 משוב מהמנחה · ${esc(f.instructor)}</h4><div class="small"><span style="color:#d97706">${"★".repeat(Math.max(1, Math.min(5, f.rating || 0)))}</span> ${esc([(f.issues || []).join(", "), f.note].filter(Boolean).join(" — ") || "ללא הערות")}</div></section>`)
            .join("")}
        </div>
        <div class="sticky-save"><button type="submit" class="primary">שמירה</button><button type="button" data-close>ביטול</button>
          <button type="button" class="danger" data-remove style="margin-inline-start:auto">מחיקת המפגש</button></div>
      </form>`;
    }
    host.innerHTML = `<div class="overlay" role="dialog" aria-modal="true"><div class="shade" data-close></div>
      <aside class="drawer" style="max-width:560px"><button class="close" aria-label="סגירה" data-close>✕</button><div class="body">${body}</div></aside></div>`;
    document.body.style.overflow = "hidden";
  }

  function render() {
    const rows = allRows();
    const monthRows = rows.filter(inRange);
    renderFilters(rows);
    renderAlerts(rows);
    renderSummary(monthRows);
    renderTable();
    renderDrawer();
  }

  // ---------------------------------------------------------------- export
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportCsv() {
    const rows = visibleRows(allRows());
    const cell = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const head = ["תאריך", "יום", "לקוח", "עיר", "קהל", "שעות", "מפגש", "נושא", "מנחים", "סטטוס"];
    const lines = rows.map((r) => [r.date, weekday(r.date), r.client, r.city, r.audience, r.time, r.number, r.topic, r.instructors.join(", "), STATUS[r.status].label].map(cell).join(","));
    // BOM so Excel opens Hebrew correctly
    download(`tachles-gantt_${ui.month}.csv`, "﻿" + [head.map(cell).join(",")].concat(lines).join("\r\n"), "text/csv;charset=utf-8");
  }

  /** Backup = the same JSON as the Clients area (one file holds clients + sessions). */
  function exportJson() {
    download(`tachles-backup_${todayIso()}.json`, JSON.stringify(clients, null, 2), "application/json");
  }
  function importJson(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(String(r.result));
        if (!Array.isArray(data) || !data.every((c) => c && typeof c.name === "string" && Array.isArray(c.sessions) && Array.isArray(c.instructors)))
          throw new Error("format");
        if (!confirm(`לייבא ${data.length} תיקי לקוח? הנתונים הנוכחיים בדפדפן הזה יוחלפו.`)) return;
        clients = data;
        save(clients);
        render();
      } catch (err) {
        alert("הקובץ לא תקין — צריך קובץ גיבוי שיוצא מהמערכת (לקוחות או גאנט).");
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- events
  const close = () => {
    ui.edit = null;
    ui.adding = false;
    renderDrawer();
  };

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, [data-close]");
    if (!t) return;
    const d = t.dataset;
    if (d.close !== undefined) return close();
    if (d.view) {
      ui.view = d.view;
      try {
        sessionStorage.setItem("tachles-gantt-view", ui.view);
      } catch (err) {
        /* ignore */
      }
      return render();
    }
    const step = (n) => (ui.view === "rolling" ? (ui.rollStart = addDaysIso(ui.rollStart, 7 * n)) : (ui.month = shiftMonth(ui.month, n)));
    if (t.id === "prevM") return step(-1), render();
    if (t.id === "nextM") return step(1), render();
    if (t.id === "thisM") return (ui.month = todayIso().slice(0, 7)), (ui.rollStart = weekStart(todayIso())), render();
    if (t.id === "addBtn") return (ui.adding = true), (ui.edit = null), renderDrawer();
    if (t.id === "csvBtn") return exportCsv();
    if (t.id === "exportBtn") return exportJson();
    if (t.id === "resetBtn") {
      if (!confirm("להחזיר את נתוני הדמה? כל הנתונים בדפדפן הזה (לקוחות ומפגשים) יוחלפו. מומלץ לייצא גיבוי קודם.")) return;
      clients = demoClients();
      save(clients);
      return render();
    }
    if (t.id === "clearF") {
      ui.q = "";
      ui.instructor = "all";
      ui.status = "all";
      $("#q").value = "";
      return render();
    }
    if (d.jumpUnmarked !== undefined) {
      const first = allRows().find((r) => r.status === "planned" && r.date < todayIso());
      if (first) (ui.month = first.date.slice(0, 7)), (ui.view = "month");
      ui.status = "planned";
      return render();
    }
    if (d.edit) return (ui.edit = d.edit), (ui.adding = false), renderDrawer();
    if (ui.edit && d.quick) {
      const [cid, sid] = ui.edit.split("|");
      return updateSession(cid, sid, { status: d.quick });
    }
    if (ui.edit && d.remove !== undefined) {
      if (!confirm("למחוק את המפגש? הוא יימחק גם מתיק הלקוח.")) return;
      const [cid, sid] = ui.edit.split("|");
      ui.edit = null;
      return removeSession(cid, sid);
    }
  });

  // click on a row (outside the buttons) opens the editor
  document.addEventListener("click", (e) => {
    if (e.target.closest("button")) return;
    const tr = e.target.closest("tr[data-row]");
    if (tr) {
      ui.edit = tr.dataset.row;
      ui.adding = false;
      renderDrawer();
    }
  });

  document.addEventListener("submit", (e) => {
    if (e.target.id !== "gform") return;
    e.preventDefault();
    const f = e.target;
    const v = (n) => f.elements[n].value;
    const number = v("number").trim() === "" ? undefined : Number(v("number"));
    if (!v("date")) return;
    const patch = { date: v("date"), time: v("time").trim(), number, topic: v("topic").trim(), status: v("status") };
    if (f.dataset.mode === "add") {
      ui.adding = false;
      ui.month = patch.date.slice(0, 7);
      if (ui.view === "rolling" && !inRange({ date: patch.date })) ui.rollStart = weekStart(patch.date);
      addSession(v("clientId"), Object.assign({ id: newId() }, patch));
    } else {
      const [cid, sid] = ui.edit.split("|");
      ui.edit = null;
      ui.month = patch.date.slice(0, 7);
      if (ui.view === "rolling" && !inRange({ date: patch.date })) ui.rollStart = weekStart(patch.date);
      updateSession(cid, sid, patch);
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "q") {
      ui.q = e.target.value;
      render();
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "fIns") return (ui.instructor = e.target.value), render();
    if (e.target.id === "fSt") return (ui.status = e.target.value), render();
    if (e.target.id === "importFile" && e.target.files[0]) {
      importJson(e.target.files[0]);
      e.target.value = "";
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && (ui.edit || ui.adding)) close();
  });
  // another tab (e.g. clients.html) changed the data → reload it here
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) clients = load();
    if (e.key === KEY || e.key === OPS_KEY) render();
  });

  // ---------------------------------------------------------------- start
  clients = load();
  render();
})();
