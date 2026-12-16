/*
 * תכל'ס — Clients area + client file (static version).
 * Everything lives in this browser's localStorage. No network calls, no keys.
 */
(function () {
  "use strict";

  const KEY = "tachles-clients-static-v1";
  const { demoClients, newId } = window.TachlesDemo;

  const ACTIVITY = {
    "not-started": { label: "טרם התחיל", chip: "c-slate", dot: "d-slate" },
    active: { label: "פעיל", chip: "c-green", dot: "d-green" },
    ended: { label: "הסתיים", chip: "c-sky", dot: "d-sky" },
    // stored key stays "paused" so old backups keep working; shown as "נעצרה" (activity that was stopped)
    paused: { label: "נעצרה", chip: "c-amber", dot: "d-amber" },
  };
  // Payment status is NOT shown on this screen — it belongs to "ניהול פיננסי" (collections.html).
  // The stored fields (payment, paidAmount) are kept untouched in the client record.
  const SET_KEY = "tachles-settings-static-v1"; // syllabi list (Settings), read-only here
  const SESSION = {
    planned: { label: "מתוכנן", cls: "s-planned" },
    done: { label: "בוצע", cls: "s-done" },
    cancelled: { label: "בוטל", cls: "s-cancelled" },
  };

  // ---------------------------------------------------------------- helpers
  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const dmy = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.${iso.slice(2, 4)}` : "—");
  const ils = (v) => (v == null || !isFinite(v) ? "—" : "₪" + Math.round(v).toLocaleString("en-US"));
  /** Only real https links are rendered as links. */
  const safeUrl = (u) => (u && /^https:\/\//i.test(String(u).trim()) ? String(u).trim() : "");
  const doneCount = (c) => c.sessions.filter((s) => s.status === "done").length;
  const sortedSessions = (c) => c.sessions.slice().sort((a, b) => a.date.localeCompare(b.date));
  function nextAndLast(c, today) {
    const live = sortedSessions(c).filter((s) => s.status !== "cancelled");
    return {
      next: live.find((s) => s.date >= today && s.status === "planned"),
      last: live.slice().reverse().find((s) => s.date < today),
    };
  }
  const $ = (sel, root) => (root || document).querySelector(sel);
  function syllabi() {
    try {
      const d = JSON.parse(localStorage.getItem(SET_KEY) || "null");
      return d && Array.isArray(d.syllabi) ? d.syllabi : [];
    } catch (e) {
      return [];
    }
  }
  /** Chosen syllabus, or the first one whose keywords appear in the program / audience ("auto"). */
  function syllabusFor(c) {
    const list = syllabi();
    if (c.syllabusId) return { s: list.find((x) => x.id === c.syllabusId), auto: false };
    const text = `${c.program || ""} ${c.audience || ""}`;
    return { s: list.find((x) => (x.match || []).some((w) => w && text.includes(w))), auto: true };
  }

  // ---------------------------------------------------------------- storage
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
      window.dispatchEvent(new Event("tachles-clients-change")); // refreshes the overview below the list
    } catch (e) {
      storageOk = false;
    }
  }
  const persist = () => {
    save(clients);
    render();
  };

  // ---------------------------------------------------------------- UI state
  const ui = { q: "", act: "all", openId: null, draft: null, fbPanel: false, fbIns: "" };

  // ---------------------------------------------------------------- list
  function progress(done, total) {
    if (!total) return `<span class="small" style="color:var(--amber)">לא הוגדר מספר מפגשים</span>`;
    const pct = Math.min(100, Math.round((done / total) * 100));
    return `<div class="bar"><div class="track"><div class="fill" style="width:${pct}%"></div></div><span class="t num">${done} / ${total} מפגשים</span></div>`;
  }

  function filtered() {
    const term = ui.q.trim().toLowerCase();
    return clients
      .filter((c) => ui.act === "all" || c.activity === ui.act)
      .filter(
        (c) =>
          !term ||
          [c.name, c.city, c.program, c.audience, c.contactName].concat(c.instructors).some((x) => x && String(x).toLowerCase().includes(term)),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "he"));
  }

  function renderList() {
    const today = todayIso();
    const shown = filtered();

    // summary
    const count = (s) => clients.filter((c) => c.activity === s).length;
    $("#summary").innerHTML =
      `<button class="sum ${ui.act === "all" ? "on" : ""}" data-act="all"><span class="l">כל הלקוחות</span><span class="v num">${clients.length}</span></button>` +
      Object.keys(ACTIVITY)
        .map(
          (k) =>
            `<button class="sum ${ui.act === k ? "on" : ""}" data-act="${k}"><span class="l"><span class="dot ${ACTIVITY[k].dot}"></span>${ACTIVITY[k].label}</span><span class="v num">${count(k)}</span></button>`,
        )
        .join("");

    // filters
    $("#fAct").innerHTML = `<option value="all">הכל</option>` + Object.keys(ACTIVITY).map((k) => `<option value="${k}">${ACTIVITY[k].label}</option>`).join("");
    $("#fAct").value = ui.act;
    $("#clearF").hidden = !(ui.q || ui.act !== "all");
    $("#shownCount").textContent = `${shown.length} מתוך ${clients.length}`;
    $("#saveErr").hidden = storageOk;

    // cards
    $("#list").innerHTML = shown.length
      ? shown
          .map((c) => {
            const { next } = nextAndLast(c, today);
            const a = ACTIVITY[c.activity] || ACTIVITY["not-started"];
            return `<button class="ccard" data-open="${esc(c.id)}">
              <div class="top"><div class="flex1"><p class="name ellipsis">${esc(c.name || "(ללא שם)")}</p>
                <p class="meta ellipsis">${esc([c.city, c.audience].filter(Boolean).join(" · "))}</p></div>
                <span class="chip ${a.chip}">${a.label}</span></div>
              <p class="prog ellipsis">${esc(c.program || "—")}</p>
              ${progress(doneCount(c), c.totalSessions)}
              <div class="row"><span>👤 ${esc(c.instructors.length ? c.instructors.join(", ") : "לא שובץ מנחה")}</span>
                <span>📅 ${next ? "הבא: " + dmy(next.date) : "אין מפגש קרוב"}</span></div>
              ${c.activity === "paused" ? `<div class="row cl-reason"><span>⏸ סיבה: ${c.pauseReason ? esc(c.pauseReason) : '<b style="color:var(--amber)">לא צוינה</b>'}</span></div>` : ""}
            </button>`;
          })
          .join("")
      : `<div class="card empty" style="grid-column:1/-1">לא נמצאו לקוחות לפי החיפוש והסינון.</div>`;
  }

  // ---------------------------------------------------------------- client file (view)
  function picker(map, value, attr) {
    return `<div class="pick">${Object.keys(map)
      .map((k) => `<button class="${k === value ? "sel " + map[k].chip : ""}" data-${attr}="${k}">${map[k].label}</button>`)
      .join("")}</div>`;
  }
  const kv = (k, v) => `<div class="kv"><span class="k">${k}</span><span class="v">${v || "—"}</span></div>`;

  function viewHtml(c) {
    const today = todayIso();
    const { next, last } = nextAndLast(c, today);
    const drive = safeUrl(c.driveFolderUrl);
    const sessions = sortedSessions(c);
    return `
      <header style="padding-inline-end:28px">
        <div class="small muted">תיק לקוח</div>
        <h3>${esc(c.name)}</h3>
        <div class="muted" style="font-size:14px">${esc([c.city, c.contactName && c.contactRole ? `${c.contactName} (${c.contactRole})` : c.contactName, c.contactPhone, c.contactEmail].filter(Boolean).join(" · "))}</div>
        <div class="btns">
          <button class="primary" data-act-edit>עריכת התיק</button>
          ${window.TachlesFeedback ? `<button data-act-fb>✉️ שליחת משוב ללקוח</button><a class="btn" target="_blank" rel="noopener" href="${esc(feedbackLink(c) + "&preview=1")}">תצוגה מקדימה / מילוי כמו הלקוח ↗</a>` : ""}
          <button class="danger" data-act-delete>מחיקה</button>
        </div>
      </header>
      <div class="stack" style="margin-top:14px">
        ${ui.fbPanel ? feedbackPanel(c) : ""}
        <section class="panel"><h4>סטטוס פעילות</h4>${picker(ACTIVITY, c.activity, "set-activity")}
          ${
            c.activity === "paused"
              ? `<label class="f" style="margin-top:10px"><span>למה הפעילות נעצרה? ${c.pauseReason ? "" : '<b style="color:var(--amber)">· חסרה סיבה</b>'}</span>
                 <input class="field" data-pause-reason maxlength="200" placeholder="למשל: בית הספר ביקש לעצור עד אחרי החגים" value="${esc(c.pauseReason || "")}"></label>`
              : ""
          }
          <p class="small muted" style="margin:8px 0 0">"נעצרה" = פעילות שהתחילה ונעצרה באמצע (הקפאה). סטטוס תשלום נמצא ב<a href="./collections.html">ניהול פיננסי</a>.</p></section>
        <section class="panel"><h4>ההזמנה</h4>
          ${kv("מה הזמינו", esc(c.program))}
          ${kv("למי", esc(c.audience))}
          ${kv("מפגשים", progress(doneCount(c), c.totalSessions))}
          ${kv("מנחים", c.instructors.length ? c.instructors.map((n) => `<span class="chip c-slate" style="margin-inline-end:4px">${esc(n)}</span>`).join("") : "לא שובץ מנחה")}
        </section>
        <section class="panel"><h4>פרטים תפעוליים (מוצגים גם באזור המנחה)</h4>
          ${kv("כתובת", esc(c.address))}
          ${kv("שעות הדרכה", esc(c.schedule) || esc([...new Set(c.sessions.map((s) => s.time).filter(Boolean))].join(", ")))}
          ${kv("חלוקת כיתות", esc(c.classes))}
          ${kv("ציוד / הערות תפעול", esc(c.equipment))}
          ${kv("סילבוס", syllabusHtml(c))}
          ${kv(
            "תעריף ומרחק למנחה",
            c.instructors.length
              ? c.instructors
                  .map((n) => {
                    const t = (c.instructorTerms || {})[n] || {};
                    return `<div>${esc(n)}: ${t.rate ? ils(t.rate) + " למפגש" : '<span class="muted">אין תעריף</span>'} · ${t.km ? esc(t.km) + " ק״מ" : '<span class="muted">אין מרחק</span>'}</div>`;
                  })
                  .join("")
              : "",
          )}
        </section>
        <section class="panel"><h4>משימות והתראות של הלקוח</h4>${window.TachlesClientItems ? itemsHtml(window.TachlesClientItems(c)) : '<p class="small muted" style="margin:0">—</p>'}</section>
        <section class="panel"><h4>תאריכים</h4>
          ${kv("התחלה – סיום", `${dmy(c.startDate)} – ${dmy(c.endDate)}`)}
          ${kv("המפגש הבא", next ? `${dmy(next.date)} ${next.time ? `<bdi dir="ltr">${esc(next.time)}</bdi>` : ""} · ${esc(next.topic)}` : "אין מפגש מתוכנן")}
          ${kv("המפגש האחרון", last ? `${dmy(last.date)} · ${esc(last.topic)}` : "עוד לא התקיים מפגש")}
        </section>
        <section class="panel"><h4>סילבוס ומפגשים (${sessions.length})<span class="end small">${
          drive ? `<a href="${esc(drive)}" target="_blank" rel="noopener noreferrer">פתיחה בדרייב ↗</a>` : `<span class="muted">אין קישור לדרייב</span>`
        }</span></h4>
          ${
            sessions.length
              ? `<ol class="sessions">${sessions
                  .map(
                    (s) => `<li><span class="n num">${s.number != null ? esc(s.number) : "·"}</span><span class="d num">${dmy(s.date)}</span>
                    <span class="flex1 ellipsis">${esc(s.topic)}</span><span class="${SESSION[s.status].cls}">${SESSION[s.status].label}</span></li>`,
                  )
                  .join("")}</ol>`
              : `<p class="muted" style="margin:0;font-size:14px">עוד לא הוזנו מפגשים.</p>`
          }
        </section>
        ${c.notes ? `<section class="panel"><h4>הערות</h4><p style="margin:0;white-space:pre-wrap;font-size:14px">${esc(c.notes)}</p></section>` : ""}
        <p class="small muted">עודכן לאחרונה ${esc(new Date(c.updatedAt).toLocaleString("he-IL"))}</p>
      </div>`;
  }

  // ---------------------------------------------------------------- client feedback (link to the client's form)
  const fbInstructor = (c) => (c.instructors.includes(ui.fbIns) ? ui.fbIns : c.instructors[0] || "");
  const feedbackLink = (c) => window.TachlesFeedback.formLink(c, fbInstructor(c));
  function feedbackPanel(c) {
    const F = window.TachlesFeedback;
    const abs = new URL(feedbackLink(c), location.href).href;
    const got = F.load(clients).items.filter((x) => x.clientId === c.id || x.school === c.name);
    const avgs = got.map(F.avg).filter((n) => n != null);
    return `<section class="panel cl-fb"><h4>✉️ שליחת משוב ללקוח</h4>
      <p class="small" style="margin:0 0 8px">הטופס כבר ממולא אוטומטית: ${esc(c.contactName || "איש קשר")}${c.contactRole ? ` (${esc(c.contactRole)})` : ""} · ${esc(c.name)} · ${esc(c.program || "—")} · ${esc(c.audience || "—")}.</p>
      ${
        c.instructors.length > 1
          ? `<label class="f"><span>המנחה שהמשוב עליו</span><select class="field" data-fb-ins>${c.instructors
              .map((n) => `<option ${n === fbInstructor(c) ? "selected" : ""}>${esc(n)}</option>`)
              .join("")}</select></label>`
          : `<div class="small">מנחה: ${esc(fbInstructor(c) || "לא שובץ")}</div>`
      }
      <div class="cl-fb-link"><input class="field" readonly dir="ltr" value="${esc(abs)}" aria-label="קישור לטופס"><button data-fb-copy>העתקת קישור</button>
        <a class="btn" target="_blank" rel="noopener" href="${esc(feedbackLink(c) + "&preview=1")}">פתיחה ↗</a></div>
      <p class="small muted" style="margin:6px 0 0">שולחים את הקישור ללקוח בווטסאפ או במייל, מהטלפון או מהמייל שלכם — המערכת לא שולחת הודעות בעצמה.
        שם ותפקיד איש הקשר לא נכנסים לקישור: הם מתמלאים מהתיק במחשב הזה, או שהלקוח מקליד אותם.
        <b>שימו לב:</b> באתר סטטי בלי שרת, משוב נשמר בדפדפן שבו מילאו אותו. לפגישה ממלאים כאן, באותו מחשב.</p>
      <div class="small" style="margin-top:6px">משובים שהתקבלו מהלקוח: <b class="num">${got.length}</b>${avgs.length ? ` · ממוצע <b class="num">${(avgs.reduce((a, b) => a + b, 0) / avgs.length).toFixed(1)}</b>` : ""} · <a href="./feedback.html">לאזור המשובים ←</a></div>
    </section>`;
  }

  function syllabusHtml(c) {
    const { s, auto } = syllabusFor(c);
    if (!s) return '<span class="muted">לא שויך סילבוס</span> · <a href="./settings.html">הגדרות ← סילבוסים</a>';
    const url = safeUrl(s.url);
    return `${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)} ↗</a>` : esc(s.label)}${auto ? ' <span class="chip c-slate">התאמה אוטומטית</span>' : ""}`;
  }
  function itemsHtml(items) {
    if (!items.length) return '<p class="small muted" style="margin:0">אין משימות או התראות פתוחות ✓</p>';
    return `<ul class="cv-items">${items
      .map(
        (it) => `<li><span class="op-sev" style="background:${it.color}"></span><div class="flex1"><div>${esc(it.title)}</div>
          <div class="small muted">${esc([it.kind, it.date ? it.dateLabel : "", it.owner].filter(Boolean).join(" · "))}</div></div>
          <span class="cv-trello" title="מוכן לחיבור עתידי לטרלו — עדיין לא מחובר">${esc(it.trelloList)}</span></li>`,
      )
      .join("")}</ul>`;
  }

  // ---------------------------------------------------------------- client file (edit / new)
  const input = (name, value, attrs) => `<input class="field" name="${name}" value="${esc(value == null ? "" : value)}" ${attrs || ""}>`;
  const fld = (label, control, hint) => `<label class="f"><span>${label}</span>${control}${hint ? `<span class="hint">${hint}</span>` : ""}</label>`;
  const options = (map, value) => Object.keys(map).map((k) => `<option value="${k}" ${k === value ? "selected" : ""}>${map[k].label}</option>`).join("");

  function sessionRow(s) {
    return `<div class="srow" data-sid="${esc(s.id)}">
      <input class="field" aria-label="מספר מפגש" type="number" min="1" data-s="number" value="${s.number != null ? esc(s.number) : ""}">
      <input class="field" aria-label="תאריך" type="date" data-s="date" value="${esc(s.date)}">
      <input class="field" aria-label="שעות" dir="ltr" placeholder="08:30–10:00" data-s="time" value="${esc(s.time || "")}">
      <input class="field topic" aria-label="נושא" placeholder="נושא המפגש" data-s="topic" value="${esc(s.topic)}">
      <select class="field" aria-label="סטטוס מפגש" data-s="status">${options(SESSION, s.status)}</select>
      <button type="button" class="danger" aria-label="מחיקת מפגש" data-s-del style="padding:4px 6px">✕</button>
    </div>`;
  }

  function formHtml(c, isNew) {
    return `<form id="cform" novalidate>
      <header style="padding-inline-end:28px"><div class="small muted">${isNew ? "לקוח חדש" : "עריכת תיק לקוח"}</div><h3>${esc(c.name || "לקוח חדש")}</h3></header>
      <div class="stack" style="margin-top:14px">
        <section class="panel"><h4>פרטי הלקוח</h4><div class="grid2">
          ${fld("שם הלקוח / בית הספר *", input("name", c.name, "required"))}
          ${fld("עיר", input("city", c.city))}
          ${fld("איש/אשת קשר", input("contactName", c.contactName))}
          ${fld("תפקיד איש הקשר", input("contactRole", c.contactRole, 'placeholder="למשל: רכזת חינוך פיננסי"'))}
          ${fld("טלפון", input("contactPhone", c.contactPhone, 'dir="ltr"'))}
          ${fld("אימייל", input("contactEmail", c.contactEmail, 'dir="ltr" type="email"'))}
        </div></section>
        <section class="panel"><h4>ההזמנה</h4><div class="grid2">
          ${fld("מה הזמינו (תוכנית / סדנה / מסלול)", input("program", c.program))}
          ${fld("למי (שכבה / כיתות / צוות / ארגון)", input("audience", c.audience))}
          ${fld("סה״כ מפגשים שהוזמנו", input("totalSessions", c.totalSessions, 'type="number" min="0"'))}
          ${fld("מנחים משובצים", input("instructors", c.instructors.join(", ")), "כמה מנחים? מפרידים בפסיק")}
          ${fld("תאריך התחלה", input("startDate", c.startDate, 'type="date"'))}
          ${fld("תאריך סיום", input("endDate", c.endDate, 'type="date"'))}
          ${fld("קישור לסילבוס / תיקייה בדרייב", input("driveFolderUrl", c.driveFolderUrl, 'dir="ltr" placeholder="https://drive.google.com/…"'), '<span id="urlHint"></span>')}
        </div></section>
        <section class="panel"><h4>סטטוס פעילות</h4><div class="grid2">
          ${fld("סטטוס פעילות", `<select class="field" name="activity">${options(ACTIVITY, c.activity)}</select>`, '"נעצרה" = פעילות שנעצרה באמצע')}
          ${fld("סיבת העצירה (אם נעצרה)", input("pauseReason", c.pauseReason, 'maxlength="200"'))}
        </div></section>
        <section class="panel"><h4>פרטים תפעוליים (מוצגים גם באזור המנחה)</h4><div class="grid2">
          ${fld("כתובת", input("address", c.address))}
          ${fld("שעות הדרכה", input("schedule", c.schedule, 'placeholder="למשל: ב׳ 10:15–11:45"'))}
          ${fld("חלוקת כיתות", input("classes", c.classes, 'placeholder="למשל: י׳1, י׳2 (ב׳) · י׳3 (ד׳)"'))}
          ${fld("ציוד / הערות תפעול", input("equipment", c.equipment))}
          ${fld(
            "סילבוס ללקוח",
            `<select class="field" name="syllabusId"><option value="">התאמה אוטומטית (לפי מילים בהגדרות)</option>${syllabi()
              .map((s) => `<option value="${esc(s.id)}" ${s.id === c.syllabusId ? "selected" : ""}>${esc(s.label)}</option>`)
              .join("")}</select>`,
            "בעתיד: הלקוח יבחר סילבוס בטופס, והבחירה תשויך כאן אוטומטית לתפעול ולמנחה",
          )}
        </div>
        <h4 style="margin-top:12px">תעריף ומרחק לכל מנחה</h4>
        ${
          c.instructors.length
            ? c.instructors
                .map((n) => {
                  const t = (c.instructorTerms || {})[n] || {};
                  return `<div class="grid2 cl-terms" data-term="${esc(n)}" style="gap:8px;align-items:end"><div class="small" style="font-weight:600">${esc(n)}</div><div class="grid2" style="gap:8px">
                    ${fld("₪ למפגש", `<input class="field" type="number" min="0" data-t="rate" value="${t.rate != null ? esc(t.rate) : ""}">`)}
                    ${fld("מרחק נסיעה (ק״מ)", `<input class="field" type="number" min="0" data-t="km" value="${t.km != null ? esc(t.km) : ""}">`)}</div></div>`;
                })
                .join("")
            : ""
        }
        <p class="small muted" style="margin:6px 0 0">השורות נבנות לפי "מנחים משובצים". הוספתם מנחה? שמרו ופתחו שוב את העריכה כדי למלא לו תעריף.</p>
        </section>
        <section class="panel"><h4>לניהול הפיננסי</h4><div class="grid2">
          ${fld("תנאי תשלום", input("paymentTerms", c.paymentTerms), 'למשל: גפ"ן · שוטף +60')}
          ${fld("סכום עסקה ₪", input("totalAmount", c.totalAmount, 'type="number" min="0"'), "סטטוס תשלום וגבייה — בעמוד ניהול פיננסי")}
        </div></section>
        <section class="panel"><h4>סילבוס ומפגשים (<span id="sCount">${c.sessions.length}</span>)<span class="end"><button type="button" data-s-add style="padding:3px 9px;font-size:12px">+ מפגש</button></span></h4>
          <div id="srows">${sortedSessions(c).map(sessionRow).join("") || `<p class="muted small" style="margin:0">אין מפגשים. לחצו "+ מפגש" כדי להוסיף.</p>`}</div>
        </section>
        <section class="panel"><h4>הערות</h4><textarea class="field" name="notes" rows="3" style="width:100%">${esc(c.notes || "")}</textarea></section>
      </div>
      <div class="sticky-save"><button type="submit" class="primary" id="saveBtn">שמירה</button><button type="button" data-act-cancel>ביטול</button></div>
    </form>`;
  }

  /** Reads the form back into ui.draft (keeps unsaved typing when sessions are added/removed). */
  function readForm() {
    const f = $("#cform");
    if (!f || !ui.draft) return;
    const v = (n) => f.elements[n].value;
    const num = (n) => (v(n).trim() === "" ? undefined : Number(v(n)));
    Object.assign(ui.draft, {
      name: v("name"),
      city: v("city"),
      contactName: v("contactName"),
      contactRole: v("contactRole").trim(),
      contactPhone: v("contactPhone"),
      contactEmail: v("contactEmail"),
      program: v("program"),
      audience: v("audience"),
      totalSessions: Math.max(0, Number(v("totalSessions")) || 0),
      instructors: v("instructors").split(",").map((x) => x.trim()).filter(Boolean),
      startDate: v("startDate") || undefined,
      endDate: v("endDate") || undefined,
      driveFolderUrl: v("driveFolderUrl").trim(),
      activity: v("activity"),
      pauseReason: v("pauseReason").trim(),
      address: v("address").trim(),
      schedule: v("schedule").trim(),
      classes: v("classes").trim(),
      equipment: v("equipment").trim(),
      syllabusId: v("syllabusId"),
      instructorTerms: Object.assign(
        {},
        ui.draft.instructorTerms || {},
        Object.fromEntries(
          [...f.querySelectorAll("[data-term]")].map((row) => {
            const g = (k) => row.querySelector(`[data-t="${k}"]`).value;
            return [row.dataset.term, { rate: g("rate") === "" ? undefined : Number(g("rate")), km: g("km") === "" ? undefined : Number(g("km")) }];
          }),
        ),
      ),
      paymentTerms: v("paymentTerms"),
      totalAmount: num("totalAmount"),
      notes: v("notes"),
      sessions: [...f.querySelectorAll(".srow")].map((row) => {
        const g = (k) => row.querySelector(`[data-s="${k}"]`).value;
        return { id: row.dataset.sid, number: g("number").trim() === "" ? undefined : Number(g("number")), date: g("date"), time: g("time"), topic: g("topic"), status: g("status") };
      }),
    });
  }

  function validateForm() {
    const f = $("#cform");
    if (!f) return;
    const url = f.elements.driveFolderUrl.value.trim();
    const bad = Boolean(url) && !safeUrl(url);
    f.elements.driveFolderUrl.classList.toggle("bad", bad);
    $("#urlHint").textContent = bad ? "צריך קישור שמתחיל ב-https://" : "";
    $("#saveBtn").disabled = !f.elements.name.value.trim() || bad;
  }

  // ---------------------------------------------------------------- drawer
  function renderDrawer() {
    const host = $("#drawerHost");
    const open = ui.openId ? clients.find((c) => c.id === ui.openId) : null;
    if (!ui.draft && !open) {
      host.innerHTML = "";
      document.body.style.overflow = "";
      return;
    }
    const isNew = ui.draft && !clients.some((c) => c.id === ui.draft.id);
    host.innerHTML = `<div class="overlay" role="dialog" aria-modal="true"><div class="shade" data-act-close></div>
      <aside class="drawer"><button class="close" aria-label="סגירה" data-act-close>✕</button>
      <div class="body">${ui.draft ? formHtml(ui.draft, isNew) : viewHtml(open)}</div></aside></div>`;
    document.body.style.overflow = "hidden";
    if (ui.draft) validateForm();
  }

  function render() {
    renderList();
    renderDrawer();
  }

  // ---------------------------------------------------------------- actions
  const closeDrawer = () => {
    ui.openId = null;
    ui.draft = null;
    render();
  };
  function update(id, patch) {
    clients = clients.map((c) => (c.id === id ? Object.assign({}, c, patch, { updatedAt: new Date().toISOString() }) : c));
    persist();
  }
  function emptyClient() {
    return {
      id: newId(), origin: "local", name: "", program: "", audience: "", totalSessions: 1, instructors: [], sessions: [],
      activity: "not-started", payment: "not-invoiced", updatedAt: new Date().toISOString(),
    };
  }
  function exportJson() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(clients, null, 2)], { type: "application/json" }));
    a.download = `tachles-clients_${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importJson(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(String(r.result));
        if (!Array.isArray(data) || !data.every((c) => c && typeof c.name === "string" && Array.isArray(c.sessions) && Array.isArray(c.instructors)))
          throw new Error("format");
        if (!confirm(`לייבא ${data.length} תיקי לקוח? הרשימה הנוכחית בדפדפן הזה תוחלף.`)) return;
        clients = data;
        ui.openId = null;
        ui.draft = null;
        persist();
      } catch (e) {
        alert("הקובץ לא תקין — צריך קובץ שיוצא מהמסך הזה (ייצוא גיבוי).");
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- events
  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, [data-act-close]");
    if (!t) return;
    const d = t.dataset;

    if (d.act !== undefined && t.classList.contains("sum")) {
      ui.act = ui.act === d.act && d.act !== "all" ? "all" : d.act;
      return renderList();
    }
    if (d.open !== undefined) {
      ui.draft = null;
      ui.fbPanel = false;
      ui.fbIns = "";
      ui.openId = d.open;
      return renderDrawer();
    }
    if (d.actClose !== undefined) return closeDrawer();
    if (t.id === "newBtn") {
      ui.openId = null;
      ui.draft = emptyClient();
      return renderDrawer();
    }
    if (t.id === "exportBtn") return exportJson();
    if (t.id === "resetBtn") {
      if (!confirm("להחזיר את נתוני הדמה? כל השינויים בדפדפן הזה יימחקו (מומלץ לייצא גיבוי קודם).")) return;
      clients = demoClients();
      closeDrawer();
      return persist();
    }
    if (t.id === "clearF") {
      ui.q = "";
      ui.act = "all";
      $("#q").value = "";
      return renderList();
    }

    const open = ui.openId ? clients.find((c) => c.id === ui.openId) : null;
    if (open && d.setActivity && d.setActivity !== open.activity) {
      const patch = { activity: d.setActivity };
      if (d.setActivity === "paused" && !open.pauseReason) {
        const r = prompt("למה הפעילות נעצרה? (אפשר להשאיר ריק ולמלא אחר כך)", "");
        if (r) patch.pauseReason = r.trim().slice(0, 200);
      }
      return update(open.id, patch);
    }
    if (open && d.actFb !== undefined) return (ui.fbPanel = !ui.fbPanel), renderDrawer();
    if (open && d.fbCopy !== undefined) {
      const inp = t.parentElement.querySelector("input");
      const done = () => (t.textContent = "הועתק ✓");
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(inp.value).then(done, () => (inp.select(), document.execCommand("copy"), done()));
      else inp.select(), document.execCommand("copy"), done();
      return;
    }
    if (open && d.actEdit !== undefined) {
      ui.draft = JSON.parse(JSON.stringify(open));
      return renderDrawer();
    }
    if (open && d.actDelete !== undefined) {
      if (!confirm(`למחוק את תיק הלקוח "${open.name}"? אי אפשר לבטל.`)) return;
      clients = clients.filter((c) => c.id !== open.id);
      ui.openId = null;
      return persist();
    }

    if (ui.draft) {
      if (d.actCancel !== undefined) {
        const existed = clients.some((c) => c.id === ui.draft.id);
        ui.openId = existed ? ui.draft.id : null;
        ui.draft = null;
        return renderDrawer();
      }
      if (d.sAdd !== undefined) {
        readForm();
        const last = sortedSessions(ui.draft).slice(-1)[0];
        const nextDate = last && last.date ? new Date(Date.parse(last.date) + 7 * 864e5).toISOString().slice(0, 10) : todayIso();
        ui.draft.sessions.push({ id: newId(), date: nextDate, time: last ? last.time : "", number: ((last && last.number) || 0) + 1, topic: "", status: "planned" });
        return renderDrawer();
      }
      if (d.sDel !== undefined) {
        readForm();
        const sid = t.closest(".srow").dataset.sid;
        ui.draft.sessions = ui.draft.sessions.filter((s) => s.id !== sid);
        return renderDrawer();
      }
    }
  });

  document.addEventListener("submit", (e) => {
    if (e.target.id !== "cform") return;
    e.preventDefault();
    readForm();
    const c = ui.draft;
    if (!c.name.trim() || (c.driveFolderUrl && !safeUrl(c.driveFolderUrl))) return;
    const clean = Object.assign({}, c, { name: c.name.trim(), updatedAt: new Date().toISOString() });
    const exists = clients.some((x) => x.id === clean.id);
    clients = exists ? clients.map((x) => (x.id === clean.id ? clean : x)) : clients.concat([clean]);
    ui.draft = null;
    ui.openId = clean.id;
    persist();
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "q") {
      ui.q = e.target.value;
      return renderList();
    }
    if (e.target.closest("#cform")) validateForm();
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "fAct") {
      ui.act = e.target.value;
      return renderList();
    }
    if (e.target.dataset && e.target.dataset.fbIns !== undefined) return (ui.fbIns = e.target.value), renderDrawer();
    if (e.target.dataset && e.target.dataset.pauseReason !== undefined && ui.openId) {
      return update(ui.openId, { pauseReason: e.target.value.trim().slice(0, 200) });
    }
    if (e.target.id === "importFile" && e.target.files[0]) {
      importJson(e.target.files[0]);
      e.target.value = "";
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && (ui.openId || ui.draft)) closeDrawer();
  });

  // another tab (e.g. gantt.html) changed the data → reload it here
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      clients = load();
      render();
    }
  });

  // ---------------------------------------------------------------- start
  clients = load();
  render();
})();
