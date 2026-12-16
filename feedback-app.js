/*
 * תכל'ס — "אזור משובים" for the ops manager (static version).
 * - All client feedback (from feedback-form.html + demo items) with filters and quick averages.
 * - Per item: internal lessons learned, points for the instructor, "שלח למנחה".
 *   Sent items (ratings + school + activity + the points) appear in the instructor's personal area.
 * Visible to the "ניהול" and "תפעול" profiles (convenience separation, not security).
 * Data: tachles-client-feedback-v1 (own export/import). No network calls, no keys.
 */
(function () {
  "use strict";

  const F = window.TachlesFeedback;
  const { demoClients } = window.TachlesDemo;
  const CLIENTS_KEY = "tachles-clients-static-v1";

  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const $ = (s) => document.querySelector(s);
  const dmy = (iso) => (iso ? new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "2-digit" }) : "");
  const fmt = (n) => (n == null ? "—" : n.toFixed(1));
  const tone = (n) => (n == null ? "var(--muted)" : n >= 4.5 ? "var(--green)" : n >= 3.5 ? "#b45309" : "var(--red)");
  const stars = (n) => `<span class="fb-stars" aria-label="${n} מתוך 5">${"★".repeat(n || 0)}<span class="fb-off">${"★".repeat(5 - (n || 0))}</span></span>`;

  function loadClients() {
    try {
      const d = JSON.parse(localStorage.getItem(CLIENTS_KEY) || "null");
      if (Array.isArray(d)) return d;
    } catch (e) {
      /* demo */
    }
    const seed = demoClients();
    try {
      localStorage.setItem(CLIENTS_KEY, JSON.stringify(seed));
    } catch (e) {
      /* ignore */
    }
    return seed;
  }

  let clients = loadClients();
  let data = F.load(clients);
  let saveOk = true;
  const ui = { q: "", client: "all", ins: "all", prog: "all", score: "all", st: "all", open: new Set() };
  const persist = () => {
    saveOk = F.save(data);
    render();
  };
  const setItem = (id, patch) => (data.items = data.items.map((x) => (x.id === id ? Object.assign({}, x, patch) : x)));
  const progType = (p) => (p || "").split(/\s+[—-]\s+/)[0] || p || "";

  function filtered() {
    const term = ui.q.trim().toLowerCase();
    return data.items
      .filter((x) => ui.client === "all" || x.school === ui.client)
      .filter((x) => ui.ins === "all" || x.instructor === ui.ins)
      .filter((x) => ui.prog === "all" || progType(x.program) === ui.prog)
      .filter((x) => ui.st === "all" || x.status === ui.st)
      .filter((x) => {
        if (ui.score === "all") return true;
        const a = F.avg(x);
        return a != null && (ui.score === "low" ? a < 3.5 : ui.score === "mid" ? a >= 3.5 && a < 4.5 : a >= 4.5);
      })
      .filter((x) => !term || [x.school, x.instructor, x.program, x.general, x.contactName, x.lessons, ...Object.values(x.notes || {})].some((v) => v && String(v).toLowerCase().includes(term)))
      .sort((a, b) => (b.at || "").localeCompare(a.at || ""));
  }

  function options(sel, values, value, all) {
    $(sel).innerHTML = `<option value="all">${all}</option>` + values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
    $(sel).value = values.includes(value) ? value : "all";
  }

  function statsHtml(list) {
    const cell = (label, v, sub, color) =>
      `<div class="panel"><div class="small muted">${label}</div><div class="num" style="font-size:26px;font-weight:700;color:${color || "inherit"}">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ""}</div>`;
    const avgOf = (qid) => {
      const v = list.map((x) => x.scores && x.scores[qid]).filter((n) => n >= 1 && n <= 5);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };
    const fresh = data.items.filter((x) => x.status === "new").length;
    const yes = list.filter((x) => x.followUp === "yes").length;
    return (
      F.QUESTIONS.map((q) => cell(`ממוצע · ${q.short}`, fmt(avgOf(q.id)), `${list.filter((x) => x.scores && x.scores[q.id]).length} דירוגים`, tone(avgOf(q.id)))).join("") +
      cell("חדשים לטיפול", fresh, "מחכים להפקת לקחים", fresh ? "var(--amber)" : "var(--green)") +
      cell("ימליצו / יחזרו", `${yes}/${list.length}`, "ענו \"כן\" לפעילות המשך")
    );
  }

  function itemHtml(x) {
    const a = F.avg(x);
    const [stLabel, stCls] = F.STATUS[x.status] || F.STATUS.new;
    const open = ui.open.has(x.id);
    return `<details class="card fb-item" data-item="${esc(x.id)}" ${open ? "open" : ""}>
      <summary>
        <span class="fb-avg num" style="color:${tone(a)}">${fmt(a)}</span>
        <span class="flex1"><b>${esc(x.school)}</b><span class="small muted"> · ${esc(progType(x.program) || "—")} · מנחה: ${esc(x.instructor || "—")}</span>
          <span class="small muted block">${esc([x.contactName, x.contactRole].filter(Boolean).join(", "))} · ${dmy(x.at)}${x.source === "form" ? " · מהטופס" : ""}</span></span>
        ${x.followUp ? `<span class="chip ${x.followUp === "yes" ? "c-green" : x.followUp === "no" ? "op-bad" : "c-slate"}">המשך: ${F.FOLLOW[x.followUp]}</span>` : ""}
        <span class="chip ${stCls}">${stLabel}</span>
      </summary>
      <div class="fb-body">
        <div class="fb-scores">${F.QUESTIONS.map(
          (q) => `<div class="fb-score"><div class="small muted">${esc(q.label)}</div><div>${stars(x.scores[q.id])} <b class="num">${x.scores[q.id] || "—"}</b></div>${
            x.notes && x.notes[q.id] ? `<div class="small">"${esc(x.notes[q.id])}"</div>` : ""
          }</div>`,
        ).join("")}</div>
        ${x.general ? `<div class="panel small"><b>נקודות כלליות מהלקוח:</b> ${esc(x.general)}</div>` : ""}
        <div class="small muted">פעילות: ${esc(x.program || "—")} · שכבה: ${esc(x.audience || "—")}</div>
        <div class="grid2" style="margin-top:10px">
          <label class="f"><span>הפקת לקחים פנימית <span class="muted">(לא נשלח למנחה)</span></span>
            <textarea class="field" rows="4" data-f="lessons" data-id="${esc(x.id)}" maxlength="1500" placeholder="מה לומדים מזה? מה משנים בתהליך / בתוכן / בתיאום?">${esc(x.lessons)}</textarea></label>
          <label class="f"><span>נקודות ודגשים לשליחה למנחה</span>
            <textarea class="field" rows="4" data-f="toInstructor" data-id="${esc(x.id)}" maxlength="1500" placeholder="מה חשוב שהמנחה ידע / ישמר / ישפר">${esc(x.toInstructor)}</textarea></label>
        </div>
        <div class="btns">
          <button class="primary" data-send="${esc(x.id)}" ${x.instructor ? "" : "disabled title=\"אין מנחה משויך למשוב\""}>${x.status === "sent" ? "שליחה מחדש למנחה" : "שלח למנחה"}${x.instructor ? " · " + esc(x.instructor) : ""}</button>
          ${x.status === "sent" ? `<button data-unsend="${esc(x.id)}">ביטול השליחה</button><span class="small muted">נשלח ${dmy(x.sentAt)}</span>` : ""}
          ${x.status === "new" ? `<button data-reviewed="${esc(x.id)}">סימון "בטיפול"</button>` : ""}
          ${x.clientId ? `<a class="btn" href="./clients.html">לתיק הלקוח</a>` : ""}
          <button class="danger" data-del="${esc(x.id)}" style="margin-inline-start:auto">מחיקה</button>
        </div>
      </div></details>`;
  }

  function render() {
    const s = window.TachlesGate && window.TachlesGate.session && window.TachlesGate.session();
    const restricted = s && s.profile !== "admin" && s.profile !== "ops";
    $("#restricted").hidden = !restricted;
    $("#content").hidden = !!restricted;
    if (restricted) return;

    const uniq = (f) => [...new Set(data.items.map(f).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
    options("#fClient", uniq((x) => x.school), ui.client, "כל הלקוחות");
    options("#fIns", uniq((x) => x.instructor), ui.ins, "כל המנחים");
    options("#fProg", uniq((x) => progType(x.program)), ui.prog, "כל הפעילויות");
    $("#fSt").innerHTML = `<option value="all">הכל</option>` + Object.keys(F.STATUS).map((k) => `<option value="${k}">${F.STATUS[k][0]} (${data.items.filter((x) => x.status === k).length})</option>`).join("");
    $("#fSt").value = ui.st;
    $("#fScore").value = ui.score;
    $("#saveErr").hidden = saveOk;

    const list = filtered();
    $("#shownCount").textContent = `${list.length} מתוך ${data.items.length}`;
    $("#stats").innerHTML = statsHtml(list);
    $("#list").innerHTML = list.length ? list.map(itemHtml).join("") : `<div class="card empty">אין משובים לפי הסינון.</div>`;
  }

  // ---------------------------------------------------------------- backup
  function exportFb() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `tachles-feedback_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importFb(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(String(r.result));
        if (!F.valid(d)) throw new Error("format");
        if (!confirm(`לייבא ${d.items.length} משובים? המשובים הנוכחיים בדפדפן הזה יוחלפו.`)) return;
        data = { kind: "tachles-client-feedback", version: 1, items: d.items };
        persist();
      } catch (e) {
        alert("הקובץ לא תקין — צריך קובץ שיוצא מאזור המשובים (ייצוא משובים).");
      }
    };
    r.readAsText(file);
  }

  /** Copy the two text boxes of one item into the data (writing = "בטיפול"). */
  function readTexts(id) {
    const patch = {};
    document.querySelectorAll(`[data-id="${CSS.escape(id)}"][data-f]`).forEach((el) => (patch[el.dataset.f] = el.value.trim().slice(0, 1500)));
    const x = data.items.find((i) => i.id === id);
    if (x && x.status === "new" && (patch.lessons || patch.toInstructor)) patch.status = "reviewed";
    setItem(id, patch);
  }

  // ---------------------------------------------------------------- events
  document.addEventListener(
    "toggle",
    (e) => {
      const d = e.target;
      if (d.dataset && d.dataset.item) d.open ? ui.open.add(d.dataset.item) : ui.open.delete(d.dataset.item);
    },
    true,
  );
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.send) {
      readTexts(d.send);
      const x = data.items.find((i) => i.id === d.send);
      if (!x || !x.instructor) return;
      if (!x.toInstructor.trim() && !confirm("לא נכתבו נקודות למנחה. לשלוח רק את הדירוגים וההערות של הלקוח?")) return;
      setItem(d.send, { status: "sent", sentAt: new Date().toISOString() });
      return persist();
    }
    if (d.unsend) return setItem(d.unsend, { status: "reviewed", sentAt: "" }), persist();
    if (d.reviewed) return setItem(d.reviewed, { status: "reviewed" }), persist();
    if (d.del) {
      if (!confirm("למחוק את המשוב? אי אפשר לבטל.")) return;
      data.items = data.items.filter((x) => x.id !== d.del);
      return persist();
    }
    if (b.id === "exportFb") return exportFb();
    if (b.id === "resetFb") {
      if (!confirm("להחזיר את משובי הדמה? המשובים בדפדפן הזה יוחלפו (מומלץ לייצא קודם).")) return;
      data = { kind: "tachles-client-feedback", version: 1, items: F.demo(clients) };
      ui.open.clear();
      return persist();
    }
    if (b.id === "clearF") {
      Object.assign(ui, { q: "", client: "all", ins: "all", prog: "all", score: "all", st: "all" });
      $("#fq").value = "";
      return render();
    }
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.f && t.dataset.id) {
      // save quietly (no redraw, so a click on "שלח למנחה" right after typing is not lost)
      readTexts(t.dataset.id);
      saveOk = F.save(data);
      $("#saveErr").hidden = saveOk;
      return;
    }
    const map = { fClient: "client", fIns: "ins", fProg: "prog", fScore: "score", fSt: "st" };
    if (map[t.id]) return (ui[map[t.id]] = t.value), render();
    if (t.id === "importFb" && t.files[0]) {
      importFb(t.files[0]);
      t.value = "";
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "fq") (ui.q = e.target.value), render();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === F.KEY) (data = F.load(clients)), render(); // a client just sent the form in another tab
    if (e.key === CLIENTS_KEY) clients = loadClients();
  });
  window.addEventListener("tachles-gate-change", render);

  render();
})();
