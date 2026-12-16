/*
 * תכל'ס — Settings (static version of /w/tachles/m/settings in Meta-OS).
 *
 * - Clients & payment terms: "שוטף + X" per client (same data the Collections page uses).
 * - Recurring loops: summary (edited on the Ops page, single source of truth).
 * - Syllabi & lesson plans: editable link library (own key).
 * - Profiles: what each gate profile is for (convenience only, not security).
 * - Data & backup: status of every key + ONE full backup file for the whole site.
 * No network calls, no keys. Real data enters only via import.
 */
(function () {
  "use strict";

  const KEYS = {
    "tachles-clients-static-v1": "לקוחות ומפגשים (לקוחות, גאנט, שבועיים קדימה)",
    "tachles-tasks-static-v1": "משימות ופגישות (שבועיים קדימה)",
    "tachles-ops-static-v1": "תפעול ואזור מנחה: לופים, בקשות להדרכות חדשות ותשובות מנחים, משובים",
    "tachles-finance-static-v1": "ניהול פיננסי: תשלומים, מקור תקציב, שוטף ויעד שנתי",
    "tachles-client-feedback-v1": "משובים מלקוחות: דירוגים, לקחים ונקודות למנחה",
    "tachles-collections-static-v1": "גבייה (מבנה ישן — מומר אוטומטית לניהול פיננסי)",
    "tachles-settings-static-v1": "הגדרות: סילבוסים ומערכי שיעור",
    "tachles-layers-map-v1": "מפת השכבות",
  };
  const CLIENTS_KEY = "tachles-clients-static-v1";
  const OPS_KEY = "tachles-ops-static-v1";
  const FIN_KEY = "tachles-finance-static-v1";
  const SET_KEY = "tachles-settings-static-v1";
  const { demoClients, newId } = window.TachlesDemo;

  const ACTIVITY = { active: "פעיל", "not-started": "טרם התחיל", ended: "הסתיים", paused: "נעצרה" };
  const OWNER = { ops: "תפעול", admin: "ניהול", content: "תוכן" };

  // ---------------------------------------------------------------- helpers
  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, "0");
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const safeUrl = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(u || "") ? u : "");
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
  const termsFromText = (txt) => {
    const m = /שוטף\s*\+\s*(\d{1,3})/.exec(txt || "");
    return m ? Number(m[1]) : undefined;
  };

  // ---------------------------------------------------------------- data
  function loadClients() {
    const d = readJson(CLIENTS_KEY);
    if (Array.isArray(d)) return d;
    const seed = demoClients();
    writeJson(CLIENTS_KEY, seed);
    return seed;
  }
  function demoSettings() {
    return {
      syllabi: [
        { id: newId(), label: "חינוך פיננסי — תיכון (דמה)", url: "", match: ["תיכון", "י׳", "יא׳"] },
        { id: newId(), label: "חינוך פיננסי — יסודי (דמה)", url: "", match: ["יסודי", "ו׳"] },
        { id: newId(), label: "כישורי חיים — תיכון (דמה)", url: "", match: ["כישורי חיים"] },
      ],
    };
  }
  function loadSettings() {
    const d = readJson(SET_KEY);
    if (d && Array.isArray(d.syllabi)) return d;
    const seed = demoSettings();
    writeJson(SET_KEY, seed);
    return seed;
  }

  let clients = [];
  let settings = null;
  let saveOk = true;
  const ui = { openFolds: new Set(["clients"]), addSyl: false };

  // ---------------------------------------------------------------- sections
  function fold(id, title, count, body) {
    return `<details class="card op-fold" data-fold="${id}" ${ui.openFolds.has(id) ? "open" : ""}>
      <summary><span class="op-ft">${title}</span>${count != null ? `<span class="chip c-slate num">${count}</span>` : ""}<span class="op-caret">▼</span></summary>
      <div class="op-body">${body}</div></details>`;
  }

  function clientsHtml() {
    const fin = readJson(FIN_KEY);
    const terms = {};
    if (fin && fin.clients) Object.keys(fin.clients).forEach((id) => fin.clients[id] && fin.clients[id].termsDays != null && fin.clients[id].termsDays !== "" && (terms[id] = fin.clients[id].termsDays));
    const missing = clients.filter((c) => terms[c.id] === undefined && termsFromText(c.paymentTerms) === undefined).length;
    return `${missing ? `<p class="small" style="margin:0 0 8px;color:var(--amber)">ל-${missing} לקוחות אין "שוטף + X" — בלי זה אין צפי תשלום בניהול פיננסי.</p>` : ""}
      <div class="g-scroll"><table class="g-table" style="min-width:560px"><thead><tr><th>לקוח</th><th>סטטוס</th><th>תנאי תשלום בתיק הלקוח</th><th>שוטף + X (ימים)</th></tr></thead><tbody>${clients
        .map((c) => {
          const fromText = termsFromText(c.paymentTerms);
          const set = terms[c.id] !== undefined;
          return `<tr><td style="font-weight:500">${esc(c.name)}</td><td class="small">${esc(ACTIVITY[c.activity] || c.activity || "")}</td>
            <td class="small muted">${esc(c.paymentTerms || "—")}</td>
            <td><input class="field num" style="width:80px;padding:4px 6px" type="number" min="0" max="365" data-terms="${esc(c.id)}" value="${set ? esc(terms[c.id]) : ""}" placeholder="${fromText !== undefined ? esc(fromText) : "חסר"}">
            ${!set && fromText !== undefined ? '<span class="small muted">מהתיק</span>' : ""}</td></tr>`;
        })
        .join("")}</tbody></table></div>
      <p class="small muted" style="margin:8px 0 0">ערך כאן גובר על הטקסט בתיק הלקוח. אותו נתון מופיע גם ב<a href="./collections.html">ניהול פיננסי</a>. שם, סטטוס ופרטים אחרים — עורכים ב<a href="./clients.html">לקוחות</a>.</p>`;
  }

  function loopsHtml() {
    const ops = readJson(OPS_KEY);
    if (!ops || !Array.isArray(ops.loops)) return `<p class="small muted" style="margin:0">הלופים נוצרים בפעם הראשונה שפותחים את <a href="./ops.html">עמוד התפעול</a>.</p>`;
    return `<ul class="op-inbox">${ops.loops
      .map(
        (l) => `<li><span class="flex1" style="font-weight:500">${esc(l.title)}${l.critical ? ' <span style="color:#dc2626" title="קריטי">●</span>' : ""}</span>
        <span class="small muted">עד ה-${esc(l.dueDay)} · ${l.everyMonths === 1 ? "כל חודש" : `כל ${esc(l.everyMonths)} חודשים`} · ${esc(OWNER[l.owner] || l.owner)} · ${l.checklist.length} פריטים</span></li>`,
      )
      .join("")}</ul><p class="small muted" style="margin:8px 0 0">עריכה, הוספה ומחיקה של לופים — ב<a href="./ops.html">תפעול</a> (כפתור "עריכת הלופ").</p>`;
  }

  function syllabiHtml() {
    const rows = settings.syllabi
      .map((s) => {
        const url = safeUrl(s.url);
        return `<tr>
          <td><input class="field" style="padding:4px 6px" data-syl="${esc(s.id)}" data-f="label" value="${esc(s.label)}" maxlength="100"></td>
          <td><input class="field" style="padding:4px 6px" dir="ltr" data-syl="${esc(s.id)}" data-f="url" value="${esc(s.url)}" placeholder="https://…" maxlength="400">${
            s.url && !url ? '<div class="small" style="color:var(--red)">רק קישור שמתחיל ב-https://</div>' : ""
          }</td>
          <td><input class="field" style="padding:4px 6px" data-syl="${esc(s.id)}" data-f="match" value="${esc(s.match.join(", "))}" maxlength="200"></td>
          <td class="nowrap">${url ? `<a class="g-mini" href="${esc(url)}" target="_blank" rel="noopener noreferrer">פתיחה ↗</a>` : ""} <button class="g-mini danger" data-del-syl="${esc(s.id)}" aria-label="מחיקה">✕</button></td></tr>`;
      })
      .join("");
    return `<div class="g-scroll"><table class="g-table" style="min-width:620px"><thead><tr><th>שם</th><th>קישור (Drive וכו׳)</th><th>מילים לזיהוי (בפסיק)</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4" class="muted small">אין קבצים.</td></tr>'}</tbody></table></div>
      <div class="btns"><button class="g-mini" data-add-syl>+ קובץ</button></div>
      <p class="small muted" style="margin:8px 0 0">"מילים לזיהוי" = מילים מתוך שם התוכנית / הקהל בתיק הלקוח, כדי לדעת איזה סילבוס שייך לאיזה לקוח (מוצג למטה).</p>
      ${syllabusMatchHtml()}`;
  }

  function syllabusMatchHtml() {
    if (!settings.syllabi.length) return "";
    const rows = clients.map((c) => {
      const text = `${c.program || ""} ${c.audience || ""}`;
      const hits = settings.syllabi.filter((s) => s.match.some((w) => w && text.includes(w)));
      return `<li><span class="flex1">${esc(c.name)}</span>${
        hits.length
          ? hits.map((s) => (safeUrl(s.url) ? `<a class="chip c-sky" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a>` : `<span class="chip c-slate">${esc(s.label)}</span>`)).join(" ")
          : '<span class="chip c-amber">אין סילבוס מתאים</span>'
      }</li>`;
    });
    return `<h4 style="margin:14px 0 6px">איזה סילבוס לכל לקוח</h4><ul class="op-inbox">${rows.join("")}</ul>`;
  }

  function profilesHtml() {
    const s = window.TachlesGate && window.TachlesGate.session && window.TachlesGate.session();
    const P = (window.TachlesGate && window.TachlesGate.PROFILES) || {};
    const desc = {
      admin: "כל העמודים, כולל ניהול פיננסי והגדרות.",
      ops: "עמודי העבודה (לקוחות, גאנט, תפעול) — בלי ניהול פיננסי.",
      finance: "ניהול פיננסי ועמודי העבודה (בלי הגדרות).",
      instructor: "אזור מנחה ועמודי העבודה (בלי ניהול פיננסי). בעתיד: רק האזור האישי שלו.",
      viewer: "עמודי העבודה (בלי ניהול פיננסי), לצפייה.",
    };
    return `<ul class="op-inbox">${Object.keys(P)
      .map((k) => `<li><b style="min-width:70px">${esc(P[k])}</b><span class="flex1 small">${desc[k] || ""}</span>${s && s.profile === k ? '<span class="chip c-green">הפרופיל שלך עכשיו</span>' : ""}</li>`)
      .join("")}</ul>
      <p class="small muted" style="margin:8px 0 0">⚠️ הפרופילים הם הפרדה לנוחות בלבד, לא אבטחה: אין סיסמאות, והכול נשמר בדפדפן הזה. לכן נתונים רגישים לא נכנסים לקוד — רק דרך ייבוא גיבוי.</p>`;
  }

  function dataHtml() {
    const rows = Object.keys(KEYS)
      .map((k) => {
        const raw = localStorage.getItem(k);
        let info = "אין נתונים (ייווצרו דמה בפתיחת העמוד)";
        if (raw) {
          const d = readJson(k);
          const n = Array.isArray(d) ? `${d.length} רשומות` : d && Array.isArray(d.lines) ? `${d.lines.length} שורות` : d && Array.isArray(d.loops) ? `${d.loops.length} לופים` : d && Array.isArray(d.syllabi) ? `${d.syllabi.length} קבצים` : d && Array.isArray(d.payments) ? `${d.payments.length} תשלומים` : d && Array.isArray(d.items) ? `${d.items.length} משובים` : "שמור";
          info = `${n} · ${(raw.length / 1024).toFixed(1)}KB`;
        }
        return `<tr><td>${esc(KEYS[k])}</td><td class="small muted" dir="ltr" style="text-align:right">${esc(k)}</td><td class="small">${esc(info)}</td></tr>`;
      })
      .join("");
    return `<div class="g-scroll"><table class="g-table" style="min-width:560px"><thead><tr><th>מה</th><th>מפתח</th><th>מצב</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="btns"><button id="exportAll" class="primary">ייצוא גיבוי מלא</button><label class="btn" for="importAll">ייבוא גיבוי מלא</label><input type="file" id="importAll" accept=".json,application/json" hidden></div>
      <p class="small muted" style="margin:8px 0 0">גיבוי מלא = קובץ אחד עם כל המודולים. ייבוא מחליף רק את המודולים שנמצאים בקובץ. שמרו את הקובץ מחוץ לתיקיית האתר ומחוץ ל-GitHub. מחיקת כל הנתונים מהדפדפן — בכפתור "נעילה", ואז במסך הכניסה: "מחיקת כל הנתונים מהדפדפן הזה".</p>`;
  }

  // ---------------------------------------------------------------- render
  function render() {
    const s = window.TachlesGate && window.TachlesGate.session && window.TachlesGate.session();
    const restricted = s && s.profile !== "admin";
    $("#restricted").hidden = !restricted;
    $("#content").hidden = !!restricted;
    if (restricted) return;
    $("#saveErr").hidden = saveOk;
    $("#folds").innerHTML =
      fold("clients", "לקוחות ותנאי תשלום", clients.length, clientsHtml()) +
      fold("loops", "לופים חוזרים", null, loopsHtml()) +
      fold("syllabi", "סילבוסים ומערכי שיעור", settings.syllabi.length, syllabiHtml()) +
      fold("profiles", "פרופילים (שער כניסה)", null, profilesHtml()) +
      fold("data", "נתונים וגיבוי", null, dataHtml());
  }
  const saveSettings = () => {
    saveOk = writeJson(SET_KEY, settings);
    render();
  };

  // ---------------------------------------------------------------- full backup
  function exportAll() {
    const out = { kind: "tachles-full-backup", exportedAt: new Date().toISOString(), data: {} };
    Object.keys(KEYS).forEach((k) => {
      const d = readJson(k);
      if (d != null) out.data[k] = d;
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
    a.download = `tachles-full-backup_${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const SHAPE = {
    "tachles-clients-static-v1": (d) => Array.isArray(d) && d.every((c) => c && typeof c.name === "string" && Array.isArray(c.sessions)),
    "tachles-tasks-static-v1": (d) => Array.isArray(d),
    "tachles-ops-static-v1": (d) => d && Array.isArray(d.loops) && Array.isArray(d.runs) && Array.isArray(d.inbox),
    "tachles-collections-static-v1": (d) => d && typeof d.terms === "object" && Array.isArray(d.lines),
    "tachles-settings-static-v1": (d) => d && Array.isArray(d.syllabi),
    "tachles-finance-static-v1": (d) => d && Array.isArray(d.payments) && d.clients && typeof d.clients === "object",
    "tachles-client-feedback-v1": (d) => d && Array.isArray(d.items),
    "tachles-layers-map-v1": (d) => d && typeof d === "object",
  };
  function importAll(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const f = JSON.parse(String(r.result));
        if (!f || f.kind !== "tachles-full-backup" || typeof f.data !== "object") throw new Error("kind");
        const keys = Object.keys(f.data).filter((k) => SHAPE[k]);
        const bad = keys.filter((k) => !SHAPE[k](f.data[k]));
        if (!keys.length || bad.length) throw new Error("shape");
        if (!confirm(`לייבא גיבוי מלא? יוחלפו בדפדפן הזה:\n• ${keys.map((k) => KEYS[k]).join("\n• ")}`)) return;
        keys.forEach((k) => writeJson(k, f.data[k]));
        clients = loadClients();
        settings = loadSettings();
        render();
        alert("הגיבוי יובא. עמודים פתוחים בלשוניות אחרות יתעדכנו אוטומטית.");
      } catch (e) {
        alert('הקובץ לא תקין — צריך קובץ "גיבוי מלא" שיוצא מעמוד ההגדרות.');
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- events
  document.addEventListener(
    "toggle",
    (e) => {
      const t = e.target;
      if (t.matches && t.matches("details[data-fold]")) t.open ? ui.openFolds.add(t.dataset.fold) : ui.openFolds.delete(t.dataset.fold);
    },
    true,
  );
  document.addEventListener("change", (e) => {
    const t = e.target;
    const d = t.dataset || {};
    if (d.terms) {
      const fin = readJson(FIN_KEY) || {};
      const cls = Object.assign({}, fin.clients || {});
      const info = Object.assign({}, cls[d.terms] || {});
      const v = t.value.trim();
      if (v === "") delete info.termsDays;
      else info.termsDays = Math.min(365, Math.max(0, Math.round(Number(v) || 0)));
      cls[d.terms] = info;
      // Without payment lines yet, the finance page creates its demo lines and keeps these terms.
      saveOk = writeJson(FIN_KEY, Object.assign({}, fin, { clients: cls }));
      return render();
    }
    if (d.syl) {
      const s = settings.syllabi.find((x) => x.id === d.syl);
      if (!s) return;
      if (d.f === "label") s.label = t.value.trim().slice(0, 100);
      if (d.f === "url") s.url = t.value.trim().slice(0, 400);
      if (d.f === "match") s.match = t.value.split(",").map((w) => w.trim()).filter(Boolean).slice(0, 20);
      return saveSettings();
    }
    if (t.id === "importAll" && t.files[0]) {
      importAll(t.files[0]);
      t.value = "";
    }
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.addSyl !== undefined) {
      settings.syllabi.push({ id: newId(), label: "קובץ חדש", url: "", match: [] });
      return saveSettings();
    }
    if (b.dataset.delSyl) {
      if (!confirm("למחוק את הקובץ מהרשימה? (הקובץ עצמו ב-Drive לא נמחק)")) return;
      settings.syllabi = settings.syllabi.filter((x) => x.id !== b.dataset.delSyl);
      return saveSettings();
    }
    if (b.id === "exportAll") return exportAll();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === CLIENTS_KEY) clients = loadClients();
    if (e.key === SET_KEY) settings = loadSettings();
    if (KEYS[e.key] || e.key === "tachles-gate-v1") render();
  });
  window.addEventListener("tachles-gate-change", render);

  // ---------------------------------------------------------------- start
  clients = loadClients();
  settings = loadSettings();
  render();
})();
