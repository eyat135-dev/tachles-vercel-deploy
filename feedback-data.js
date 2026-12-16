/*
 * תכל'ס — client feedback: shared data layer (used by feedback-form.html, feedback.html,
 * clients.html and instructor.html).
 *
 * One localStorage key with its own backup:  tachles-client-feedback-v1
 *   { kind: "tachles-client-feedback", version: 1, items: [ ... ] }
 * item = { id, at, source: "form" | "demo",
 *          clientId, school, contactName, contactRole, program, audience, instructor,
 *          scores: { learning, content, instructor, coordination }   (1–5 or null)
 *          notes:  { learning, content, instructor, coordination }   (free text, optional)
 *          followUp: "yes" | "maybe" | "no" | "", general,
 *          status: "new" | "reviewed" | "sent",          (ops workflow)
 *          lessons,          internal lessons learned (ops only, never shown to the instructor)
 *          toInstructor,     points written for the instructor
 *          sentAt }          when ops sent it to the instructor area
 * Demo items are invented. No network calls, no keys.
 */
(function () {
  "use strict";

  const KEY = "tachles-client-feedback-v1";
  const QUESTIONS = [
    { id: "learning", label: "איך הייתה חוויית הלמידה של התלמידים?", short: "חוויית למידה" },
    { id: "content", label: "איך היה התוכן המקצועי והרלוונטיות שלו?", short: "תוכן" },
    { id: "instructor", label: "איך היה המנחה בהעברת הפעילות בכיתה?", short: "מנחה" },
    { id: "coordination", label: "איך הייתה ההתנהלות והתקשורת השוטפת סביב תיאום הפעילות?", short: "התנהלות" },
  ];
  const FOLLOW = { yes: "כן", maybe: "אולי", no: "לא" };
  const STATUS = { new: ["חדש", "c-amber"], reviewed: ["בטיפול / הופקו לקחים", "c-sky"], sent: ["נשלח למנחה", "c-green"] };

  const newId = () => Math.random().toString(36).slice(2, 10);
  const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();

  /** 4 invented feedback items tied to the demo clients (matched by name, so they work after a reset too). */
  function demo(clients) {
    const by = (name) => (clients || []).find((c) => c.name === name) || {};
    const base = (c, instructor) => ({
      id: newId(), source: "demo", clientId: c.id || "", school: c.name || "", contactName: c.contactName || "", contactRole: c.contactRole || "",
      program: c.program || "", audience: c.audience || "", instructor,
    });
    const orn = by("תיכון אורנים (דמה)");
    const dek = by("חטיבת ביניים הדקל (דמה)");
    const reut = by("מקיף רעות (דמה)");
    const shachar = by("אולפנת השחר (דמה)");
    return [
      Object.assign(base(orn, "נועה כהן"), {
        at: daysAgo(3), scores: { learning: 5, content: 5, instructor: 5, coordination: 4 },
        notes: { learning: "התלמידים מחכים למפגש כל שבוע (דמה)", content: "", instructor: "נועה מחוברת מאוד לתלמידים (דמה)", coordination: "פעם אחת השעה התעדכנה מאוחר (דמה)" },
        followUp: "yes", general: "נשמח להרחיב לשכבת י״א בשנה הבאה (דמה)",
        status: "sent", lessons: "לקוח חזק להמשך — להציע הרחבה לי״א. לסגור שעות שבוע מראש.", toInstructor: "כל הכבוד! הרכזת ציינה במיוחד את החיבור לתלמידים. להמשיך עם הדוגמאות מהחיים.", sentAt: daysAgo(1),
      }),
      Object.assign(base(dek, "אורי שלום"), {
        at: daysAgo(5), scores: { learning: 4, content: 3, instructor: 4, coordination: 3 },
        notes: { learning: "", content: "המודל העסקי היה קצת מופשט לכיתה ח׳ (דמה)", instructor: "", coordination: "לא קיבלנו תזכורת לפני המפגש (דמה)" },
        followUp: "maybe", general: "כדאי יותר דוגמאות מעולם של בני נוער (דמה)",
        status: "reviewed", lessons: "להתאים את מפגש 3 (מודל עסקי) לגיל — לעדכן מערך. להוסיף תזכורת לרכזת יומיים לפני.", toInstructor: "במפגש הבא: דוגמאות קרובות לעולם של כיתה ח׳ (אפליקציות, משחקים).", sentAt: "",
      }),
      Object.assign(base(reut, "אורי שלום"), {
        at: daysAgo(18), scores: { learning: 5, content: 4, instructor: 5, coordination: 5 },
        notes: { learning: "יום שיא מעולה (דמה)", content: "", instructor: "", coordination: "" },
        followUp: "yes", general: "נשמח לסדנת המשך (דמה)",
        status: "sent", lessons: "פתח לבקשת המשך — נפתחה בקשה להדרכה חדשה בתפעול.", toInstructor: "משוב מצוין על יום השיא. הלקוח רוצה המשך — ייתכן שנציע לך.", sentAt: daysAgo(15),
      }),
      Object.assign(base(shachar, "דנה פרץ"), {
        at: daysAgo(1), scores: { learning: 3, content: 4, instructor: 4, coordination: 2 },
        notes: { learning: "", content: "", instructor: "", coordination: "המפגש בוטל ברגע האחרון ולא היה ברור מי מעדכן (דמה)" },
        followUp: "maybe", general: "חשוב לנו תיאום מסודר יותר לפני שממשיכים (דמה)",
        status: "new", lessons: "", toInstructor: "", sentAt: "",
      }),
    ];
  }

  function load(clients) {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d && Array.isArray(d.items)) return d;
    } catch (e) {
      /* fall back to demo */
    }
    const seed = { kind: "tachles-client-feedback", version: 1, items: demo(clients) };
    save(seed);
    return seed;
  }
  function save(d) {
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    } catch (e) {
      return false;
    }
  }
  /** Average of the answered questions (1–5), or null. */
  function avg(item) {
    const v = QUESTIONS.map((q) => item.scores && item.scores[q.id]).filter((x) => x >= 1 && x <= 5);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  const valid = (d) => d && Array.isArray(d.items) && d.items.every((x) => x && typeof x.school === "string" && x.scores && typeof x.scores === "object");

  /** The client-facing link. Only non-personal details travel in the URL (client id, school, activity, age group,
   *  instructor). The contact's name and role are filled in from the client file on this computer, or typed by the client. */
  function formLink(c, instructor) {
    const p = new URLSearchParams();
    if (c.id) p.set("c", c.id);
    if (c.name) p.set("s", c.name);
    if (c.program) p.set("p", c.program);
    if (c.audience) p.set("a", c.audience);
    if (instructor) p.set("i", instructor);
    return "./feedback-form.html?" + p.toString();
  }

  window.TachlesFeedback = { KEY, QUESTIONS, FOLLOW, STATUS, load, save, demo, avg, valid, formLink, newId };
})();
