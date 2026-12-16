/*
 * תכל'ס — personal area for ONE instructor (static version).
 *
 * Reads:  clients + sessions (shared with Clients / Gantt), syllabi (Settings),
 *         new-session requests sent by ops (ops store → offers).
 * Writes: - feedback after a session → ops inbox (shown in Ops and as 💬 in the Gantt);
 *           optionally marks the session "בוצע" in the Gantt;
 *         - a weekly summary → ops inbox;
 *         - the instructor's answer to a request (accept / interested / decline) → ops store.
 * No network calls, no keys. Everything stays in this browser's localStorage.
 */
(function () {
  "use strict";

  const CLIENTS_KEY = "tachles-clients-static-v1";
  const OPS_KEY = "tachles-ops-static-v1";
  const SET_KEY = "tachles-settings-static-v1";
  const { demoClients, newId } = window.TachlesDemo;
  const RANGES = { two: ["שבועיים קדימה", 14], month: ["חודש קדימה", 30] };
  const DOW = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  const RESP = { accept: ["מאשר/ת", "c-green"], interest: ["מעוניין/ת, יש שאלות", "c-sky"], decline: ["לא מתאים לי", "op-bad"] };
  const ISSUES = ["ציוד / מקרן", "משמעת", "תוכן לא התאים", "זמנים / איחור", "תיאום מול בית הספר"];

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
  const dm = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}` : "");
  const dow = (iso) => DOW[new Date(iso + "T00:00:00Z").getUTCDay()];
  const weekStart = (iso) => addDays(iso, -new Date(iso + "T00:00:00Z").getUTCDay());
  const ils = (v) => (v == null || !isFinite(v) ? "—" : "₪" + Math.round(v).toLocaleString("en-US"));
  const safeUrl = (u) => (u && /^https:\/\//i.test(String(u).trim()) ? String(u).trim() : "");
  const telHref = (p) => String(p || "").replace(/[^\d+]/g, "");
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
  let clients = [];
  let ops = { loops: [], runs: [], inbox: [], offers: [] };
  let syllabi = [];
  let saveOk = true;

  function loadAll() {
    const c = readJson(CLIENTS_KEY);
    if (Array.isArray(c)) clients = c;
    else writeJson(CLIENTS_KEY, (clients = demoClients()));
    const o = readJson(OPS_KEY);
    // the ops page seeds its own demo data; until it is opened we work with an empty store
    ops = o && Array.isArray(o.inbox) ? Object.assign({ loops: [], runs: [], offers: [] }, o) : { loops: [], runs: [], inbox: [], offers: [], _empty: true };
    if (!Array.isArray(ops.offers)) ops.offers = [];
    const s = readJson(SET_KEY);
    syllabi = s && Array.isArray(s.syllabi) ? s.syllabi : [];
  }
  function saveOps() {
    const copy = Object.assign({}, ops);
    delete copy._empty;
    // ops page not opened yet: ask it to add its default loops / demo requests on first open
    if (ops._empty) Object.assign(copy, { loops: copy.loops || [], runs: copy.runs || [], needsDefaults: true });
    saveOk = writeJson(OPS_KEY, copy);
    render();
  }

  const allNames = () =>
    [...new Set(clients.flatMap((c) => c.instructors || []).concat(ops.offers.filter((o) => o.status === "sent").flatMap((o) => o.suggested || [])))]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "he"));

  // ---------------------------------------------------------------- who am I
  const gate = window.TachlesGate && window.TachlesGate.session ? window.TachlesGate.session() : null;
  const ui = { who: "", range: "two", open: new Set(), fbOpen: null, hClient: "all" };
  const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
  function pickWho() {
    const names = allNames();
    if (gate && gate.profile === "instructor" && names.includes(gate.name)) return gate.name;
    let saved = "";
    try {
      saved = sessionStorage.getItem("tachles-instructor-who") || "";
    } catch (e) {
      /* ignore */
    }
    return names.includes(saved) ? saved : names[0] || "";
  }
  const locked = () => gate && gate.profile === "instructor" && allNames().includes(gate.name);

  // ---------------------------------------------------------------- per-instructor views
  const mine = () => clients.filter((c) => (c.instructors || []).includes(ui.who));
  function mySessions() {
    return mine()
      .flatMap((c) => {
        const live = c.sessions.filter((s) => s.status !== "cancelled" && s.date).sort((a, b) => a.date.localeCompare(b.date));
        return c.sessions.filter((s) => s.date).map((s) => Object.assign({ c, isFirst: live[0] && live[0].id === s.id }, s));
      })
      .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
  }
  const terms = (c) => ((c.instructorTerms || {})[ui.who]) || {};
  function syllabusFor(c) {
    if (c.syllabusId) return { s: syllabi.find((x) => x.id === c.syllabusId), auto: false };
    const text = `${c.program || ""} ${c.audience || ""}`;
    return { s: syllabi.find((x) => (x.match || []).some((w) => w && text.includes(w))), auto: true };
  }
  const myFeedback = () => ops.inbox.filter((x) => x.kind === "feedback" && x.instructor === ui.who);
  const myOffers = () => ops.offers.filter((o) => o.status === "sent" && (o.suggested || []).includes(ui.who));

  // ---------------------------------------------------------------- render pieces
  function header() {
    const names = allNames();
    const sel = $("#who");
    sel.innerHTML = names.length ? names.map((n) => `<option ${n === ui.who ? "selected" : ""}>${esc(n)}</option>`).join("") : "<option>אין מנחים בנתונים</option>";
    sel.disabled = locked() || !names.length;
    $("#rangeSel").innerHTML = Object.keys(RANGES)
      .map((k) => `<button class="${ui.range === k ? "on" : ""}" data-range="${k}">${RANGES[k][0]}</button>`)
      .join("");
    $("#saveErr").hidden = saveOk;
  }

  function banner() {
    const fresh = myOffers().filter((o) => !(o.responses || {})[ui.who]);
    $("#banner").innerHTML = fresh.length
      ? `<div class="panel in-banner" role="status">🔔 <b>${fresh.length === 1 ? "הצעה חדשה להדרכה" : `${fresh.length} הצעות חדשות להדרכה`}</b> ${fresh.length === 1 ? "מחכה" : "מחכות"} לתשובה שלך: ${fresh
          .map((o) => esc(o.title))
          .join(" · ")} — <a href="#offers">לתשובה ↓</a></div>`
      : "";
  }

  function stats(sessions, today, end) {
    const upcoming = sessions.filter((s) => s.status === "planned" && s.date >= today && s.date <= end);
    const earn = upcoming.reduce((sum, s) => sum + (Number(terms(s.c).rate) || 0), 0);
    const fbIds = new Set(myFeedback().map((f) => f.sessionId));
    const missing = sessions.filter((s) => s.status !== "cancelled" && s.date <= today && s.date >= addDays(today, -21) && !fbIds.has(s.id)).length;
    const st = (label, v, tone) =>
      `<div class="panel"><div class="small muted">${label}</div><div class="num" style="font-size:26px;font-weight:700;color:${tone || "inherit"}">${v}</div></div>`;
    $("#stats").innerHTML =
      st(`הדרכות ב${RANGES[ui.range][0]}`, upcoming.length) +
      st("לקוחות שלי", mine().length) +
      st("צפי הכנסה בטווח", ils(earn), "var(--green)") +
      st("משובים חסרים (3 שבועות)", missing, missing ? "var(--amber)" : "var(--green)");
  }

  function sessionsHtml(sessions, today, end) {
    const list = sessions.filter((s) => s.status === "planned" && s.date >= today && s.date <= end);
    if (!list.length) return `<div class="card empty">אין הדרכות מתוכננות ב${RANGES[ui.range][0]}.</div>`;
    const days = [...new Set(list.map((s) => s.date))];
    return `<div class="dc-grid">${days
      .map((d) => {
        const rows = list.filter((s) => s.date === d);
        return `<section class="card dc-card ${d === today ? "dc-today" : ""}"><h3>יום ${dow(d)} <span class="num muted" style="font-weight:400">${dm(d)}</span>${
          d === today ? ' <span class="chip c-sky">היום</span>' : ""
        }<span class="chip c-slate num" style="margin-inline-start:auto">${rows.length}</span></h3><ul class="dc-list">${rows
          .map((s) => {
            const key = "s|" + s.id;
            const open = ui.open.has(key);
            const t = terms(s.c);
            return `<li class="dc-row"><button class="dc-line" data-toggle="${esc(key)}" aria-expanded="${open}">
                <span class="dc-time num" dir="ltr">${esc((s.time || "").split(/[–-]/)[0] || "—")}</span>
                <span class="dc-name ellipsis">${esc(s.c.name)}${s.isFirst ? ' <span class="g-new">🆕 מפגש ראשון</span>' : ""}${s.c.activity === "paused" ? ' <span class="chip c-amber">⏸ הפעילות נעצרה</span>' : ""}</span>
                <span class="dc-meta">מפגש ${esc(s.number || "?")}</span><span class="dc-caret">${open ? "▲" : "▼"}</span></button>${
                  open
                    ? `<div class="dc-detail">${s.c.activity === "paused" ? `<div style="color:var(--amber)">הפעילות נעצרה${s.c.pauseReason ? ": " + esc(s.c.pauseReason) : ""} — לבדוק מול התפעול לפני שיוצאים.</div>` : ""}<div>נושא: ${esc(s.topic || "—")}</div><div>שעות: <bdi dir="ltr">${esc(s.time || "—")}</bdi></div>
                       <div>כתובת: ${esc(s.c.address || "לא הוזנה")}${t.km ? ` · ${esc(t.km)} ק״מ` : ""}</div><div>כיתות: ${esc(s.c.classes || s.c.audience || "—")}</div>
                       ${s.c.equipment ? `<div>ציוד: ${esc(s.c.equipment)}</div>` : ""}<div>איש קשר: ${esc([s.c.contactName, s.c.contactPhone].filter(Boolean).join(" · ") || "—")}</div></div>`
                    : ""
                }</li>`;
          })
          .join("")}</ul></section>`;
      })
      .join("")}</div>`;
  }

  function offersHtml() {
    const list = myOffers();
    if (!list.length) return `<div class="card empty">אין כרגע הצעות פתוחות עבורך. כשמנהל התפעול ישלח הצעה — היא תופיע כאן.</div>`;
    return `<div class="dc-grid">${list
      .map((o) => {
        const r = (o.responses || {})[ui.who];
        return `<section class="card dc-card ${r ? "" : "in-offer-new"}"><h3>${r ? "" : "🔔 "}${esc(o.title)}</h3>
          <div class="small">${esc([o.clientName, o.city].filter(Boolean).join(" · "))}</div>
          <div class="small muted">ימים: ${esc((o.days || []).join(", ") || "—")} · ${o.time ? `<bdi dir="ltr">${esc(o.time)}</bdi> · ` : ""}${esc(o.sessions || "?")} מפגשים${o.start ? ` · מ-${dm(o.start)}` : ""}</div>
          ${o.details ? `<p class="small" style="margin:6px 0;white-space:pre-wrap">${esc(o.details)}</p>` : ""}
          ${r ? `<p class="small" style="margin:6px 0">התשובה שלך: <span class="chip ${RESP[r.status][1]}">${RESP[r.status][0]}</span>${r.note ? ` "${esc(r.note)}"` : ""}</p>` : ""}
          <input class="field" data-offer-note="${esc(o.id)}" maxlength="200" placeholder="הערה למנהל התפעול (לא חובה)" value="${esc(r ? r.note || "" : "")}">
          <div class="btns">${Object.keys(RESP)
            .map((k) => `<button class="g-mini ${r && r.status === k ? "primary" : ""}" data-respond="${esc(o.id)}" data-status="${k}">${RESP[k][0]}</button>`)
            .join("")}</div></section>`;
      })
      .join("")}</div>`;
  }

  function feedbackHtml(sessions, today) {
    const from = addDays(today, -21);
    const list = sessions.filter((s) => s.status !== "cancelled" && s.date <= today && s.date >= from).reverse();
    if (!list.length) return `<div class="card empty">אין הדרכות שהתקיימו בשלושת השבועות האחרונים.</div>`;
    const fb = myFeedback();
    const weeks = [...new Set(list.map((s) => weekStart(s.date)))];
    return weeks
      .map((w) => {
        const rows = list.filter((s) => weekStart(s.date) === w);
        const weekly = ops.inbox.find((x) => x.kind === "weekly" && x.instructor === ui.who && x.week === w);
        return `<section class="card in-week"><h3>שבוע ${dm(w)} – ${dm(addDays(w, 6))}</h3><ul class="op-inbox">${rows
          .map((s) => {
            const f = fb.filter((x) => x.sessionId === s.id).slice(-1)[0];
            const formOpen = ui.fbOpen === s.id;
            return `<li style="display:block"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <span class="num" style="min-width:64px">${dow(s.date)} ${dm(s.date)}</span><b class="flex1">${esc(s.c.name)} · מפגש ${esc(s.number || "?")}</b>
                <span class="${s.status === "done" ? "s-done" : "s-planned"}">${s.status === "done" ? "בוצע" : "לא סומן בגאנט"}</span>
                ${f ? `<span class="chip c-green">משוב נשלח ${"★".repeat(Math.max(1, Math.min(5, f.rating || 0)))}</span>` : `<button class="g-mini primary" data-fb="${esc(s.id)}">${formOpen ? "סגירה" : "כתיבת משוב"}</button>`}
              </div>${f ? `<div class="small muted" style="margin-top:2px">${esc([(f.issues || []).join(", "), f.note].filter(Boolean).join(" — ") || "ללא הערות")}</div>` : ""}${
              formOpen && !f
                ? `<form class="in-fb" data-fb-form="${esc(s.id)}">
                    <div class="in-stars">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" ${n === 4 ? "checked" : ""}> ${"★".repeat(n)}</label>`).join("")}</div>
                    <div class="op-days">${ISSUES.map((x) => `<label class="op-check"><input type="checkbox" name="issue" value="${esc(x)}"> ${esc(x)}</label>`).join("")}</div>
                    <input class="field" name="note" maxlength="300" placeholder="איך היה? מה צריך מהתפעול? (לא חובה)">
                    ${s.status === "planned" ? '<label class="op-check"><input type="checkbox" name="markDone" checked> לסמן בגאנט שהמפגש בוצע</label>' : ""}
                    <div class="btns"><button type="submit" class="primary">שליחת משוב</button></div></form>`
                : ""
            }</li>`;
          })
          .join("")}</ul>
          <label class="f" style="margin-top:8px"><span>סיכום שבועי (לא חובה)</span>
            <textarea class="field" rows="2" data-weekly="${esc(w)}" maxlength="500" placeholder="מה עבד השבוע, מה כדאי לשפר">${esc(weekly ? weekly.note : "")}</textarea></label>
          ${weekly ? '<div class="small muted">נשמר ונשלח לתפעול ✓</div>' : ""}</section>`;
      })
      .join("");
  }

  function clientsHtml(sessions) {
    const list = mine().sort((a, b) => a.name.localeCompare(b.name, "he"));
    if (!list.length) return `<div class="card empty">${ui.who ? "אין לקוחות משויכים." : "בחרו מנחה."}</div>`;
    const row = (k, v) => `<div class="kv"><span class="k">${k}</span><span class="v">${v || '<span class="muted">לא הוזן</span>'}</span></div>`;
    return `<div class="stack">${list
      .map((c) => {
        const t = terms(c);
        const mineS = sessions.filter((s) => s.c.id === c.id && s.status !== "cancelled");
        const done = mineS.filter((s) => s.status === "done").length;
        const rate = Number(t.rate) || 0;
        const { s: syl, auto } = syllabusFor(c);
        const url = syl ? safeUrl(syl.url) : "";
        const drive = safeUrl(c.driveFolderUrl);
        const hours = c.schedule || [...new Set(c.sessions.map((s) => s.time).filter(Boolean))].join(", ");
        return `<details class="card in-client"><summary><b class="flex1">${esc(c.name)}</b><span class="small muted">${esc(c.city || "")}</span>
            <span class="chip c-slate num">${done}/${mineS.length} מפגשים</span></summary>
          <div class="grid2" style="margin-top:10px">
            <section class="panel"><h4>איש קשר</h4>
              ${row("שם", esc(c.contactName))}
              ${row("טלפון", c.contactPhone ? `<a href="tel:${esc(telHref(c.contactPhone))}" dir="ltr">${esc(c.contactPhone)}</a>` : "")}
              ${row("אימייל", c.contactEmail ? `<span dir="ltr">${esc(c.contactEmail)}</span>` : "")}
              ${row("כתובת", esc(c.address))}
              ${row("מרחק נסיעה", t.km ? `${esc(t.km)} ק״מ` : "")}</section>
            <section class="panel"><h4>ההדרכה</h4>
              ${row("תוכנית", esc(c.program))}
              ${row("שעות הדרכה", esc(hours))}
              ${row("חלוקת כיתות", esc(c.classes || c.audience))}
              ${row("ציוד / הערות", esc(c.equipment || c.notes))}
              ${row("מנחים נוספים", esc((c.instructors || []).filter((n) => n !== ui.who).join(", ") || "—"))}</section>
            <section class="panel"><h4>סילבוס מותאם</h4>
              ${row("סילבוס", syl ? `${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(syl.label)} ↗</a>` : esc(syl.label)}${auto ? ' <span class="chip c-slate">התאמה אוטומטית</span>' : ""}` : "")}
              ${row("תיקיית לקוח", drive ? `<a href="${esc(drive)}" target="_blank" rel="noopener noreferrer">פתיחה ↗</a>` : "")}
              <div class="in-flow small"><b>תהליך עתידי:</b> הלקוח בוחר סילבוס בטופס ← משויך אוטומטית לתפעול ← מופיע כאן אצל המנחה.</div></section>
            <section class="panel"><h4>כמה אני מרוויח/ה מהעסקה</h4>
              ${row("תעריף למפגש", rate ? ils(rate) : "")}
              ${row("מפגשים שלי (בגאנט)", `<span class="num">${mineS.length}</span>`)}
              ${row("סה״כ צפוי", rate ? `<b>${ils(rate * mineS.length)}</b>` : "")}
              ${row("כבר בוצע", rate ? ils(rate * done) : "")}
              <div class="small muted">לפי מפגשים בגאנט × התעריף בתיק הלקוח.</div></section>
          </div></details>`;
      })
      .join("")}</div>`;
  }

  /** Everything this instructor already did: done sessions (all time), by month, with feedback and earnings;
   *  plus requests they answered / were assigned to. Read-only. */
  function historyHtml(sessions, today) {
    const past = sessions.filter((s) => s.date <= today && s.status !== "planned").reverse();
    const done = past.filter((s) => s.status === "done");
    const shown = past.filter((s) => ui.hClient === "all" || s.c.id === ui.hClient);
    const fb = myFeedback();
    const rate = (s) => Number(terms(s.c).rate) || 0;
    const total = done.reduce((sum, s) => sum + rate(s), 0);
    const clientsDone = [...new Map(done.map((s) => [s.c.id, s.c])).values()];
    const fbCount = done.filter((s) => fb.some((f) => f.sessionId === s.id)).length;
    const head = `<div class="in-hsum">
        <span><b class="num">${done.length}</b> הדרכות שבוצעו</span><span><b class="num">${clientsDone.length}</b> לקוחות</span>
        <span><b class="num">${ils(total)}</b> סה״כ הכנסה (לפי תעריף)</span><span><b class="num">${fbCount}/${done.length}</b> עם משוב</span>
        <label class="in-who">לקוח <select class="field" id="hClient"><option value="all">כל הלקוחות</option>${clientsDone
          .map((c) => `<option value="${esc(c.id)}" ${c.id === ui.hClient ? "selected" : ""}>${esc(c.name)}</option>`)
          .join("")}</select></label></div>`;
    if (!shown.length) return head + `<div class="card empty">עדיין אין הדרכות שבוצעו.</div>`;
    const months = [...new Set(shown.map((s) => s.date.slice(0, 7)))];
    const body = months
      .map((m, i) => {
        const rows = shown.filter((s) => s.date.slice(0, 7) === m);
        const mDone = rows.filter((s) => s.status === "done");
        return `<details class="card in-client in-hmonth" ${i === 0 ? "open" : ""}><summary><b class="flex1">${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}</b>
            <span class="chip c-green num">${mDone.length} בוצעו</span>${rows.length > mDone.length ? `<span class="chip c-slate num">${rows.length - mDone.length} בוטלו</span>` : ""}
            <span class="small num">${ils(mDone.reduce((sum, s) => sum + rate(s), 0))}</span></summary>
          <div class="g-scroll" style="margin-top:8px"><table class="g-table"><thead><tr><th>תאריך</th><th>לקוח</th><th>מפגש</th><th>נושא</th><th>סטטוס</th><th>משוב</th><th>תעריף</th></tr></thead><tbody>${rows
            .map((s) => {
              const f = fb.filter((x) => x.sessionId === s.id).slice(-1)[0];
              return `<tr><td class="num nowrap">${dm(s.date)}</td><td>${esc(s.c.name)}</td><td class="num">${esc(s.number || "—")}</td><td>${esc(s.topic || "—")}</td>
                <td><span class="${s.status === "done" ? "s-done" : "s-cancelled"}">${s.status === "done" ? "בוצע" : "בוטל"}</span></td>
                <td class="small">${f ? `<span style="color:#d97706">${"★".repeat(Math.max(1, Math.min(5, f.rating || 0)))}</span> ${esc(f.note || (f.issues || []).join(", "))}` : '<span class="muted">—</span>'}</td>
                <td class="num nowrap">${s.status === "done" && rate(s) ? ils(rate(s)) : "—"}</td></tr>`;
            })
            .join("")}</tbody></table></div></details>`;
      })
      .join("");
    const answered = ops.offers.filter((o) => (o.responses || {})[ui.who] || o.assignedTo === ui.who);
    const offers = answered.length
      ? `<section class="card in-client" style="margin-top:12px"><h3 style="margin:0 0 6px;font-size:15px">בקשות שעניתי עליהן</h3><ul class="op-inbox">${answered
          .map((o) => {
            const r = (o.responses || {})[ui.who];
            return `<li><span class="flex1">${esc(o.title)} <span class="small muted">${esc(o.clientName || "")}</span></span>${
              o.assignedTo === ui.who ? '<span class="chip c-green">שובצתי</span>' : r ? `<span class="chip ${RESP[r.status][1]}">${RESP[r.status][0]}</span>` : ""
            }<span class="small muted num">${r ? dm(r.at.slice(0, 10)) : ""}</span></li>`;
          })
          .join("")}</ul></section>`
      : "";
    return head + `<div class="stack">${body}</div>` + offers;
  }

  /** Client feedback that ops sent to this instructor (ratings, school, activity, points for me). Internal lessons are not shown. */
  function fromClientsHtml() {
    const F = window.TachlesFeedback;
    if (!F) return "";
    const list = F.load(clients).items.filter((x) => x.status === "sent" && x.instructor === ui.who).sort((a, b) => (b.sentAt || "").localeCompare(a.sentAt || ""));
    if (!list.length) return `<div class="card empty">עדיין אין משובים מלקוחות שנשלחו אליך. מנהל התפעול שולח אותם מאזור המשובים אחרי שהוא עובר עליהם.</div>`;
    const all = (qid) => {
      const v = list.map((x) => x.scores[qid]).filter((n) => n >= 1 && n <= 5);
      return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "—";
    };
    const star = (n) => `<span style="color:#d97706">${"★".repeat(n || 0)}</span><span style="color:#e2e8f0">${"★".repeat(5 - (n || 0))}</span>`;
    const recent = (iso) => iso && Date.now() - Date.parse(iso) < 7 * 864e5;
    return `<div class="in-hsum">${F.QUESTIONS.map((q) => `<span>${esc(q.short)}: <b class="num">${all(q.id)}</b></span>`).join("")}<span class="muted">ממוצע מ-${list.length} משובים</span></div>
      <div class="dc-grid">${list
        .map(
          (x) => `<section class="card dc-card ${recent(x.sentAt) ? "in-offer-new" : ""}"><h3>${recent(x.sentAt) ? '<span class="chip c-amber">חדש</span> ' : ""}${esc(x.school)}</h3>
          <div class="small muted">${esc(x.program || "—")} · ${esc(x.audience || "")} · ${esc([x.contactName, x.contactRole].filter(Boolean).join(", "))}</div>
          <ul class="in-fbq">${F.QUESTIONS.map(
            (q) => `<li><span class="flex1">${esc(q.short)}</span>${star(x.scores[q.id])}${x.notes && x.notes[q.id] ? `<div class="small muted" style="flex-basis:100%">"${esc(x.notes[q.id])}"</div>` : ""}</li>`,
          ).join("")}</ul>
          ${x.general ? `<p class="small" style="margin:6px 0">💬 ${esc(x.general)}</p>` : ""}
          ${x.toInstructor ? `<div class="in-points"><b>נקודות ודגשים מהתפעול:</b><div style="white-space:pre-wrap">${esc(x.toInstructor)}</div></div>` : ""}
          <div class="small muted" style="margin-top:6px">נשלח אליך ${x.sentAt ? new Date(x.sentAt).toLocaleDateString("he-IL") : ""}</div></section>`,
        )
        .join("")}</div>`;
  }

  function render() {
    if (!ui.who || !allNames().includes(ui.who)) ui.who = pickWho();
    const today = todayIso();
    const end = addDays(today, RANGES[ui.range][1] - 1);
    const sessions = mySessions();
    header();
    banner();
    stats(sessions, today, end);
    $("#sessions").innerHTML = sessionsHtml(sessions, today, end);
    $("#offers").innerHTML = offersHtml();
    $("#feedback").innerHTML = feedbackHtml(sessions, today);
    $("#fromClients").innerHTML = fromClientsHtml();
    $("#myClients").innerHTML = clientsHtml(sessions);
    $("#history").innerHTML = historyHtml(sessions, today);
  }

  // ---------------------------------------------------------------- events
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.range) return (ui.range = d.range), render();
    if (d.toggle) return ui.open.has(d.toggle) ? ui.open.delete(d.toggle) : ui.open.add(d.toggle), render();
    if (d.fb) return (ui.fbOpen = ui.fbOpen === d.fb ? null : d.fb), render();
    if (d.respond) {
      const note = (document.querySelector(`[data-offer-note="${CSS.escape(d.respond)}"]`) || {}).value || "";
      ops.offers = ops.offers.map((o) =>
        o.id === d.respond ? Object.assign({}, o, { responses: Object.assign({}, o.responses || {}, { [ui.who]: { status: d.status, note: note.trim().slice(0, 200), at: new Date().toISOString() } }) }) : o,
      );
      return saveOps();
    }
  });

  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (!f.dataset.fbForm) return;
    e.preventDefault();
    const s = mySessions().find((x) => x.id === f.dataset.fbForm);
    if (!s) return;
    const rating = Number((f.querySelector('[name="rating"]:checked') || {}).value) || 4;
    ops.inbox.push({
      id: newId(), kind: "feedback", at: new Date().toISOString(), status: "open",
      instructor: ui.who, client: s.c.name, clientId: s.c.id, sessionId: s.id, number: s.number, date: s.date, week: weekStart(s.date),
      rating, issues: [...f.querySelectorAll('[name="issue"]:checked')].map((x) => x.value), note: f.elements.note.value.trim().slice(0, 300),
    });
    // connected to the Gantt: optionally mark the session as done in the shared client store
    if (f.elements.markDone && f.elements.markDone.checked) {
      clients = clients.map((c) =>
        c.id !== s.c.id ? c : Object.assign({}, c, { updatedAt: new Date().toISOString(), sessions: c.sessions.map((x) => (x.id === s.id ? Object.assign({}, x, { status: "done" }) : x)) }),
      );
      saveOk = writeJson(CLIENTS_KEY, clients) && saveOk;
    }
    ui.fbOpen = null;
    saveOps();
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "hClient") return (ui.hClient = t.value), render();
    if (t.id === "who") {
      ui.who = t.value;
      ui.hClient = "all";
      ui.open.clear();
      try {
        sessionStorage.setItem("tachles-instructor-who", ui.who);
      } catch (err) {
        /* ignore */
      }
      return render();
    }
    if (t.dataset && t.dataset.weekly) {
      const note = t.value.trim().slice(0, 500);
      const i = ops.inbox.findIndex((x) => x.kind === "weekly" && x.instructor === ui.who && x.week === t.dataset.weekly);
      if (i >= 0) ops.inbox[i] = Object.assign({}, ops.inbox[i], { note, status: "open", at: new Date().toISOString() });
      else if (note) ops.inbox.push({ id: newId(), kind: "weekly", at: new Date().toISOString(), status: "open", instructor: ui.who, week: t.dataset.weekly, date: t.dataset.weekly, note });
      saveOps();
    }
  });

  // ops sent a new request in another tab → it "jumps" here right away
  window.addEventListener("storage", (e) => {
    if ([CLIENTS_KEY, OPS_KEY, SET_KEY, "tachles-client-feedback-v1"].includes(e.key)) {
      loadAll();
      render();
    }
  });
  window.addEventListener("tachles-gate-change", () => location.reload());

  // ---------------------------------------------------------------- start
  loadAll();
  render();
})();
