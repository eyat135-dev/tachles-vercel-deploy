/*
 * Demo client files — invented schools and people, for trying the screens only.
 * No real data, no API keys, no network calls.
 * Dates are built relative to "today" so every file always has past and upcoming sessions.
 *
 * Field names match the Meta-OS client model, so a future version can fill them
 * from Monday.com (read-only) and Google Drive without changing the screens.
 */
(function () {
  "use strict";

  const newId = () => Math.random().toString(36).slice(2, 10);
  const iso = (d) => d.toISOString().slice(0, 10);
  const addDays = (base, days) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + days);
    return d;
  };

  /** Weekly sessions starting `startOffset` days from today; past ones are "done". */
  function weekly(today, startOffset, topics, time, cancelledIdx) {
    const t = iso(today);
    return topics.map((topic, i) => {
      const date = iso(addDays(today, startOffset + i * 7));
      const status = (cancelledIdx || []).includes(i) ? "cancelled" : date < t ? "done" : "planned";
      return { id: newId(), date, time, number: i + 1, topic, status };
    });
  }

  const HS = ["מה זה כסף ולמה צריך תקציב", "תקציב אישי ראשון", "הבנק שלי: עו״ש, כרטיסים ועמלות", "תלוש שכר וזכויות עובדים", "חיסכון וריבית דריבית", "השקעות למתחילים", "ניהול סיכונים בהשקעות", "אשראי, הלוואות ומינוס", "צרכנות נבונה ופרסום", "סיכום ופרויקט אישי"];
  const ELEM = ["כסף בחיים שלנו", "צרכים ורצונות", "מטבעות ושטרות", "חוסכים למטרה", "קונים בחכמה", "יזמות קטנה בכיתה"];
  const ENTRE = ["מרעיון למיזם", "מי הלקוח שלי", "מודל עסקי פשוט", "תמחור ועלויות", "שיווק ברשתות", "פיץ׳ מול משקיעים", "מצגת סיום"];

  function demoClients(now) {
    now = now || new Date();
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const stamp = now.toISOString();
    const c = (x) => {
      const dates = x.sessions.map((s) => s.date).sort();
      return Object.assign({ id: newId(), origin: "local", updatedAt: stamp, startDate: dates[0], endDate: dates[dates.length - 1] }, x);
    };

    return [
      c({
        name: "תיכון אורנים (דמה)", city: "רמת השרון", contactName: "מיכל לוי", contactPhone: "050-0000001",
        program: "תוכנית תהליכית — חינוך פיננסי לתיכון", audience: "שכבת י׳ · 4 כיתות", totalSessions: 10,
        instructors: ["נועה כהן"], sessions: weekly(today, -42, HS, "10:15–11:45"),
        activity: "active", payment: "partial", paymentTerms: "גפ״ן · שוטף +60", totalAmount: 18000, paidAmount: 7200,
        driveFolderUrl: "https://drive.google.com/", notes: "רכזת מבקשת עדכון אחרי כל מפגש.",
      }),
      c({
        name: "חטיבת ביניים הדקל (דמה)", city: "חדרה", contactName: "יוסי מזרחי",
        program: "תוכנית תהליכית — יזמות", audience: "שכבת ח׳ · 3 כיתות", totalSessions: 7,
        instructors: ["אורי שלום", "דנה פרץ"], sessions: weekly(today, -14, ENTRE, "08:30–10:00"),
        activity: "active", payment: "awaiting", paymentTerms: "גפ״ן", totalAmount: 12600, paidAmount: 0,
      }),
      c({
        name: "יסודי שקד (דמה)", city: "באר שבע", contactName: "רונית אזולאי",
        program: "תוכנית תהליכית — כסף בחיים שלנו", audience: "כיתות ה׳–ו׳", totalSessions: 6,
        instructors: ["נועה כהן"], sessions: weekly(today, 10, ELEM, "09:00–10:30"),
        activity: "not-started", payment: "not-invoiced", paymentTerms: "תל״ן · שוטף +30", totalAmount: 7800,
      }),
      c({
        name: "מקיף רעות (דמה)", city: "מודיעין", contactName: "אבי ברק",
        program: "סדנת שיא — יום חינוך פיננסי", audience: "שכבת י״א · כל השכבה", totalSessions: 1,
        instructors: ["אורי שלום", "נועה כהן", "דנה פרץ"],
        sessions: [{ id: newId(), date: iso(addDays(today, -20)), time: "08:00–13:00", number: 1, topic: "יום שיא: תקציב, חיסכון והשקעות", status: "done" }],
        activity: "ended", payment: "paid", paymentTerms: "שוטף +30", totalAmount: 6500, paidAmount: 6500,
      }),
      c({
        name: "אולפנת השחר (דמה)", city: "ירושלים", contactName: "שרה גולד",
        program: "תוכנית תהליכית — חינוך פיננסי לתיכון", audience: "שכבת ט׳ · 2 כיתות", totalSessions: 10,
        instructors: ["דנה פרץ"], sessions: weekly(today, -35, HS, "11:00–12:30", [3]),
        activity: "paused", payment: "partial", paymentTerms: "גפ״ן · שוטף +60", totalAmount: 9000, paidAmount: 2700,
        notes: "הקפאה עד אחרי החגים — לחזור לתאם מועדים.",
      }),
      c({
        name: "צוות מורים — מתנ״ס הגליל (דמה)", city: "כרמיאל", contactName: "חן אברהם",
        program: "השתלמות מורים — הוראת חינוך פיננסי", audience: "צוות מורים · 20 משתתפים", totalSessions: 4,
        instructors: ["אורי שלום"], sessions: weekly(today, 3, ["מבוא והכלים בכיתה", "תקציב ובנקאות", "השקעות וסיכון", "בניית יחידת הוראה"], "16:00–19:00"),
        activity: "not-started", payment: "awaiting", paymentTerms: "שוטף +45", totalAmount: 8400, paidAmount: 0,
      }),
    ];
  }

  window.TachlesDemo = { demoClients, newId };
})();
