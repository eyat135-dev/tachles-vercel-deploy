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
    paused: { label: "בהקפאה", chip: "c-amber", dot: "d-amber" },
    ended: { label: "הסתיים", chip: "c-sky", dot: "d-sky" },
  };
  const PAYMENT = {
    "not-invoiced": { label: "טרם הוצאה חשבונית", chip: "c-slate" },
    awaiting: { label: "ממתין לתשלום", chip: "c-amber" },
    partial: { label: "שולם חלקית", chip: "c-orange" },
    paid: { label: "שולם במלואו", chip: "c-green" },
  };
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
  const ui = { q: "", act: "all", pay: "all", openId: null, draft: null };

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
      .filter((c) => ui.pay === "all" || c.payment === ui.pay)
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
    $("#fPay").innerHTML =
      `<option value="all">הכל</option>` +
      Object.keys(PAYMENT)
        .map((k) => `<option value="${k}">${PAYMENT[k].label} (${clients.filter((c) => c.payment === k).length})</option>`)
        .join("");
    $("#fPay").value = ui.pay;
    $("#clearF").hidden = !(ui.q || ui.act !== "all" || ui.pay !== "all");
    $("#shownCount").textContent = `${shown.length} מתוך ${clients.length}`;
    $("#saveErr").hidden = storageOk;

    // cards
    $("#list").innerHTML = shown.length
      ? shown
          .map((c) => {
            const { next } = nextAndLast(c, today);
            const a = ACTIVITY[c.activity] || ACTIVITY["not-started"];
            const p = PAYMENT[c.payment] || PAYMENT["not-invoiced"];
            return `<button class="ccard" data-open="${esc(c.id)}">
              <div class="top"><div class="flex1"><p class="name ellipsis">${esc(c.name || "(ללא שם)")}</p>
                <p class="meta ellipsis">${esc([c.city, c.audience].filter(Boolean).join(" · "))}</p></div>
                <span class="chip ${a.chip}">${a.label}</span></div>
              <p class="prog ellipsis">${esc(c.program || "—")}</p>
              ${progress(doneCount(c), c.totalSessions)}
              <div class="row"><span>👤 ${esc(c.instructors.length ? c.instructors.join(", ") : "לא שובץ מנחה")}</span>
                <span>📅 ${next ? "הבא: " + dmy(next.date) : "אין מפגש קרוב"}</span></div>
              <div class="row"><span class="chip ${p.chip}">${p.label}</span>${c.paymentTerms ? `<span>${esc(c.paymentTerms)}</span>` : ""}</div>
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
        <div class="muted" style="font-size:14px">${esc([c.city, c.contactName, c.contactPhone, c.contactEmail].filter(Boolean).join(" · "))}</div>
        <div class="btns">
          <button class="primary" data-act-edit>עריכת התיק</button>
          <button class="danger" data-act-delete>מחיקה</button>
        </div>
      </header>
      <div class="stack" style="margin-top:14px">
        <div class="grid2">
          <section class="panel"><h4>סטטוס פעילות</h4>${picker(ACTIVITY, c.activity, "set-activity")}</section>
          <section class="panel"><h4>סטטוס תשלומים</h4>${picker(PAYMENT, c.payment, "set-payment")}
            <p class="small muted" style="margin:8px 0 0">${c.paymentTerms ? "תנאים: " + esc(c.paymentTerms) : "לא הוגדרו תנאי תשלום"}${
              c.totalAmount != null ? ` · שולם ${ils(c.paidAmount || 0)} מתוך ${ils(c.totalAmount)}` : ""
            }</p></section>
        </div>
        <section class="panel"><h4>ההזמנה</h4>
          ${kv("מה הזמינו", esc(c.program))}
          ${kv("למי", esc(c.audience))}
          ${kv("מפגשים", progress(doneCount(c), c.totalSessions))}
          ${kv("מנחים", c.instructors.length ? c.instructors.map((n) => `<span class="chip c-slate" style="margin-inline-end:4px">${esc(n)}</span>`).join("") : "לא שובץ מנחה")}
        </section>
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
        <section class="panel"><h4>סטטוסים</h4><div class="grid2">
          ${fld("סטטוס פעילות", `<select class="field" name="activity">${options(ACTIVITY, c.activity)}</select>`)}
          ${fld("סטטוס תשלומים", `<select class="field" name="payment">${options(PAYMENT, c.payment)}</select>`)}
          ${fld("תנאי תשלום", input("paymentTerms", c.paymentTerms), 'למשל: גפ"ן · שוטף +60')}
          <div class="grid2" style="gap:8px">
            ${fld("סכום עסקה ₪", input("totalAmount", c.totalAmount, 'type="number" min="0"'))}
            ${fld("שולם ₪", input("paidAmount", c.paidAmount, 'type="number" min="0"'))}
          </div>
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
      payment: v("payment"),
      paymentTerms: v("paymentTerms"),
      totalAmount: num("totalAmount"),
      paidAmount: num("paidAmount"),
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
      ui.pay = "all";
      $("#q").value = "";
      return renderList();
    }

    const open = ui.openId ? clients.find((c) => c.id === ui.openId) : null;
    if (open && d.setActivity && d.setActivity !== open.activity) return update(open.id, { activity: d.setActivity });
    if (open && d.setPayment && d.setPayment !== open.payment) return update(open.id, { payment: d.setPayment });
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
    if (e.target.id === "fPay") {
      ui.pay = e.target.value;
      return renderList();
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
