/*
 * תכל'ס — the client's feedback form (what the school sees).
 * Filled in automatically from the link (?c=client id &s=school &p=activity &a=age group &i=instructor)
 * and, on a computer that has the system data, from the client file (contact name + role).
 * Submitting saves the answer in this browser's localStorage (tachles-client-feedback-v1) and shows a thank-you.
 * No network calls, no keys.
 */
(function () {
  "use strict";

  const F = window.TachlesFeedback;
  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const params = new URLSearchParams(location.search);
  const $ = (s) => document.querySelector(s);

  function allClients() {
    try {
      const list = JSON.parse(localStorage.getItem("tachles-clients-static-v1") || "null");
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }
  const clientFromStore = (id) => (id ? allClients().find((x) => x.id === id) || null : null);
  const c = clientFromStore(params.get("c"));
  const instructors = c && Array.isArray(c.instructors) ? c.instructors : [];
  const info = {
    contactName: (c && c.contactName) || "",
    contactRole: (c && c.contactRole) || "",
    school: params.get("s") || (c && c.name) || "",
    program: params.get("p") || (c && c.program) || "",
    audience: params.get("a") || (c && c.audience) || "",
    instructor: params.get("i") || (instructors.length === 1 ? instructors[0] : ""),
  };
  const answers = { scores: {}, notes: {}, followUp: "" };
  let editInfo = !info.contactName || !info.school; // open the details for editing when something is missing

  if (params.get("preview") === "1") $("#preview").hidden = false;

  const LABELS = { contactName: "שם ממלא/ת הטופס", contactRole: "תפקיד", school: "בית הספר / הארגון", program: "הפעילות / הסילבוס", audience: "שכבת גיל", instructor: "המנחה" };
  const SCALE = { 1: "חלש", 2: "סביר", 3: "טוב", 4: "טוב מאוד", 5: "מצוין" };

  function infoHtml() {
    if (!editInfo)
      return `<section class="ff-card ff-info"><div class="ff-info-grid">${Object.keys(LABELS)
        .map((k) => `<div><span class="ff-k">${LABELS[k]}</span><span class="ff-v">${esc(info[k]) || '<span class="muted">—</span>'}</span></div>`)
        .join("")}</div><button type="button" class="linkbtn" data-edit-info>עריכת הפרטים</button></section>`;
    return `<section class="ff-card ff-info"><div class="ff-info-grid">${Object.keys(LABELS)
      .map((k) =>
        k === "instructor" && instructors.length > 1
          ? `<label><span class="ff-k">${LABELS[k]}</span><select class="field" data-info="${k}"><option value=""></option>${instructors
              .map((n) => `<option ${n === info[k] ? "selected" : ""}>${esc(n)}</option>`)
              .join("")}</select></label>`
          : `<label><span class="ff-k">${LABELS[k]}${k === "contactName" || k === "school" ? " *" : ""}</span><input class="field" data-info="${k}" maxlength="120" value="${esc(info[k])}"></label>`,
      )
      .join("")}</div></section>`;
  }

  function questionHtml(q, i) {
    const v = answers.scores[q.id];
    const noteOpen = answers.notes[q.id] !== undefined;
    return `<section class="ff-card ff-q"><h2><span class="ff-n">${i + 1}</span>${esc(q.label)}</h2>
      <div class="ff-scale" role="radiogroup" aria-label="${esc(q.label)}">${[1, 2, 3, 4, 5]
        .map((n) => `<button type="button" role="radio" aria-checked="${v === n}" class="${v === n ? "on" : ""}" data-score="${q.id}" data-v="${n}"><b>${n}</b><span>${SCALE[n]}</span></button>`)
        .join("")}</div>
      ${
        noteOpen
          ? `<textarea class="field ff-note" rows="2" data-note="${q.id}" maxlength="500" placeholder="רוצים להרחיב? (לא חובה)">${esc(answers.notes[q.id])}</textarea>`
          : `<button type="button" class="linkbtn ff-add-note" data-open-note="${q.id}">+ הוספת הערה (לא חובה)</button>`
      }</section>`;
  }

  function render() {
    const missing = F.QUESTIONS.filter((q) => !answers.scores[q.id]).length;
    $("#app").innerHTML = `
      <header class="ff-head"><div class="ff-logo"><span class="dot"></span>תכל'ס</div>
        <h1>נשמח לשמוע איך היה</h1>
        <p>המשוב שלכם עוזר לנו לשפר את הפעילות בבית הספר שלכם ובבתי ספר נוספים. זה לוקח כ-2 דקות.</p></header>
      ${infoHtml()}
      ${F.QUESTIONS.map(questionHtml).join("")}
      <section class="ff-card ff-q"><h2><span class="ff-n">5</span>תרצו שנחזור לפעילות המשך / תמליצו עלינו לבתי ספר נוספים?</h2>
        <div class="ff-follow" role="radiogroup">${Object.keys(F.FOLLOW)
          .map((k) => `<button type="button" role="radio" aria-checked="${answers.followUp === k}" class="${answers.followUp === k ? "on" : ""}" data-follow="${k}">${F.FOLLOW[k]}</button>`)
          .join("")}</div></section>
      <section class="ff-card ff-q"><h2><span class="ff-n">6</span>נקודות כלליות להתייחסות</h2>
        <textarea class="field" rows="4" id="general" maxlength="1500" placeholder="הערות, המלצות או דגשים לשיפור">${esc(answers.general || "")}</textarea></section>
      <div class="ff-send"><button type="button" class="primary" id="send">שליחת המשוב</button>
        <span class="small muted" id="sendHint">${missing ? `נשארו ${missing} שאלות דירוג` : "אפשר לשלוח 🙂"}</span></div>`;
  }

  function thanks() {
    $("#app").innerHTML = `<section class="ff-card ff-thanks"><div class="ff-big">🙏</div><h1>תודה רבה!</h1>
      <p>המשוב התקבל. הוא יעבור לצוות התפעול ולמנחה כדי שנמשיך להשתפר.</p>
      <p class="small muted">${esc(info.school)}${info.program ? " · " + esc(info.program) : ""}</p></section>`;
    window.scrollTo(0, 0);
  }

  function readInfo() {
    document.querySelectorAll("[data-info]").forEach((el) => (info[el.dataset.info] = el.value.trim()));
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.editInfo !== undefined) return (editInfo = true), render();
    readInfo();
    const g = $("#general");
    if (g) answers.general = g.value;
    if (d.score) return (answers.scores[d.score] = Number(d.v)), render();
    if (d.openNote) return (answers.notes[d.openNote] = ""), render();
    if (d.follow) return (answers.followUp = d.follow), render();
    if (b.id === "send") {
      if (!info.contactName || !info.school) {
        editInfo = true;
        render();
        return alert("רק עוד דבר קטן: שם ממלא/ת הטופס ובית הספר.");
      }
      const missing = F.QUESTIONS.filter((q) => !answers.scores[q.id]);
      if (missing.length) return alert(`נשמח לדירוג גם עבור: ${missing.map((q) => q.short).join(", ")}`);
      const data = F.load(allClients());
      data.items.push({
        id: F.newId(), at: new Date().toISOString(), source: "form", clientId: (c && c.id) || params.get("c") || "",
        school: info.school, contactName: info.contactName, contactRole: info.contactRole, program: info.program, audience: info.audience, instructor: info.instructor,
        scores: Object.assign({}, answers.scores),
        notes: Object.fromEntries(F.QUESTIONS.map((q) => [q.id, (answers.notes[q.id] || "").trim()])),
        followUp: answers.followUp, general: (answers.general || "").trim(),
        status: "new", lessons: "", toInstructor: "", sentAt: "",
      });
      if (!F.save(data)) return alert("השמירה נכשלה בדפדפן הזה. נסו שוב או פנו אלינו ישירות.");
      return thanks();
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.dataset && e.target.dataset.note) answers.notes[e.target.dataset.note] = e.target.value;
  });

  render();
})();
