/*
 * תכל'ס — entry gate (convenience only, NOT security).
 *
 * This is a static site: everything runs in the browser, so this screen cannot
 * protect anything. It only keeps things tidy: who is working on this computer
 * (profile + name), a lock button, and auto-lock after 12 hours.
 * There are no passwords, keys or network calls here.
 * Real data never lives in the code — it is imported from a backup file into
 * this browser's localStorage.
 *
 * Load it in <head> on every page:  <script src="./gate.js"></script>
 */
(function () {
  "use strict";

  const KEY = "tachles-gate-v1";
  const MAX_HOURS = 12;
  const DATA_KEYS = ["tachles-clients-static-v1", "tachles-layers-map-v1", "tachles-tasks-static-v1", "tachles-ops-static-v1", "tachles-collections-static-v1", "tachles-settings-static-v1", "tachles-schools-static-v1", "tachles-finance-static-v1", "tachles-client-feedback-v1"];
  const PROFILES = {
    admin: "ניהול",
    ops: "תפעול",
    finance: "פיננסים",
    instructor: "מנחה",
    viewer: "צפייה",
  };

  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

  function getSession() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s && PROFILES[s.profile] && Date.now() - s.at < MAX_HOURS * 3600e3) return s;
    } catch (e) {
      /* no session */
    }
    return null;
  }
  const setSession = (s) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) {
      /* storage blocked: the gate simply shows again next time */
    }
  };
  const clearSession = () => {
    try {
      localStorage.removeItem(KEY);
    } catch (e) {
      /* ignore */
    }
  };

  // Hide the page until the gate decides (avoids a flash of content).
  const css = `
    html.tg-locked body > *:not(#tg-gate) { visibility: hidden !important; }
    #tg-gate { position: fixed; inset: 0; z-index: 1000; overflow-y: auto; background: #f6f7f9; color: #1d2433;
      font-family: "Segoe UI", "Arial Hebrew", Arial, sans-serif; direction: rtl; display: flex; align-items: flex-start; justify-content: center; padding: 6vh 16px 24px; }
    #tg-gate .box { width: 100%; max-width: 440px; background: #fff; border: 1px solid #e3e6ec; border-radius: 16px; padding: 22px; box-shadow: 0 10px 30px rgba(15,23,42,.08); }
    #tg-gate h1 { margin: 0 0 2px; font-size: 22px; display: flex; align-items: center; gap: 8px; }
    #tg-gate h1 .dot { width: 10px; height: 10px; border-radius: 50%; background: #10b981; display: inline-block; }
    #tg-gate p { margin: 0; }
    #tg-gate .muted { color: #667085; font-size: 14px; }
    #tg-gate .lbl { display: block; font-size: 12.5px; font-weight: 600; color: #667085; margin: 16px 0 6px; }
    #tg-gate .profiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    #tg-gate .profiles button { font: inherit; font-size: 14px; padding: 10px; border-radius: 10px; border: 1px solid #cfd4dc; background: #fff; cursor: pointer; color: #1d2433; }
    #tg-gate .profiles button.on { border-color: #0f172a; box-shadow: 0 0 0 1px #0f172a; font-weight: 600; }
    #tg-gate input { font: inherit; font-size: 14px; width: 100%; border: 1px solid #cfd4dc; border-radius: 10px; padding: 9px 11px; box-sizing: border-box; }
    #tg-gate .go { margin-top: 16px; width: 100%; font: inherit; font-size: 15px; font-weight: 600; padding: 10px; border-radius: 10px; border: 0; background: #0f172a; color: #fff; cursor: pointer; }
    #tg-gate .go:disabled { opacity: .4; cursor: not-allowed; }
    #tg-gate .note { margin-top: 16px; padding: 10px 12px; border-radius: 10px; background: #fef3c7; color: #92400e; font-size: 13px; line-height: 1.5; }
    #tg-gate .wipe { margin-top: 12px; background: none; border: 0; padding: 0; font: inherit; font-size: 12.5px; color: #b42318; text-decoration: underline; cursor: pointer; }
    .tg-user { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: #334155; white-space: nowrap; }
    .tg-user .tg-badge { background: #f1f5f9; border-radius: 999px; padding: 2px 9px; }
    .tg-user button { font: inherit; font-size: 13px; border: 1px solid #e3e6ec; background: #fff; border-radius: 8px; padding: 4px 10px; cursor: pointer; color: #1d2433; }
    .tg-user button:hover { background: #f0f2f5; }
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  let session = getSession();
  if (!session) document.documentElement.classList.add("tg-locked");

  function showGate() {
    document.documentElement.classList.add("tg-locked");
    let picked = "";
    const last = (() => {
      try {
        return JSON.parse(localStorage.getItem(KEY + "-last") || "null");
      } catch (e) {
        return null;
      }
    })();
    if (last && PROFILES[last.profile]) picked = last.profile;

    const gate = document.createElement("div");
    gate.id = "tg-gate";
    gate.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="tg-title">
      <h1 id="tg-title"><span class="dot"></span>תכל'ס</h1>
      <p class="muted">מערכת ניהול · בחרו פרופיל כדי להתחיל לעבוד</p>
      <span class="lbl">פרופיל</span>
      <div class="profiles">${Object.keys(PROFILES)
        .map((k) => `<button type="button" data-p="${k}" class="${k === picked ? "on" : ""}">${PROFILES[k]}</button>`)
        .join("")}</div>
      <label class="lbl" for="tg-name">שם (לא חובה)</label>
      <input id="tg-name" autocomplete="off" maxlength="40" placeholder="למשל: אילון" value="${esc(last ? last.name : "")}">
      <button class="go" id="tg-go" ${picked ? "" : "disabled"}>כניסה</button>
      <div class="note"><b>שימו לב:</b> זה שער נוחות בלבד, לא מנגנון אבטחה. האתר סטטי וכל הקוד רץ בדפדפן, ולכן אין כאן סיסמה ואי אפשר להגן דרכו על מידע.
        נתונים אמיתיים (לקוחות, טלפונים, סכומים) לא נמצאים בקוד — הם נטענים רק דרך <b>ייבוא גיבוי</b> ונשמרים בדפדפן הזה בלבד.
        הכניסה ננעלת אוטומטית אחרי ${MAX_HOURS} שעות.</div>
      <button class="wipe" id="tg-wipe" type="button">מחשב משותף? מחיקת כל הנתונים מהדפדפן הזה</button>
    </div>`;
    document.body.appendChild(gate);

    const go = gate.querySelector("#tg-go");
    const name = gate.querySelector("#tg-name");
    gate.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.p) {
        picked = b.dataset.p;
        gate.querySelectorAll("[data-p]").forEach((x) => x.classList.toggle("on", x === b));
        go.disabled = false;
        name.focus();
      }
      if (b.id === "tg-go" && picked) enter();
      if (b.id === "tg-wipe") {
        if (!confirm("למחוק מהדפדפן הזה את כל נתוני תכל'ס (לקוחות, מפגשים, מפת השכבות והכניסה)? אי אפשר לבטל — מומלץ לייצא גיבוי קודם.")) return;
        DATA_KEYS.concat([KEY, KEY + "-last"]).forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch (err) {
            /* ignore */
          }
        });
        location.reload();
      }
    });
    name.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && picked) enter();
    });

    function enter() {
      session = { profile: picked, name: name.value.trim().slice(0, 40), at: Date.now() };
      setSession(session);
      try {
        localStorage.setItem(KEY + "-last", JSON.stringify({ profile: session.profile, name: session.name }));
      } catch (e) {
        /* ignore */
      }
      gate.remove();
      document.documentElement.classList.remove("tg-locked");
      addUserBar();
      window.dispatchEvent(new Event("tachles-gate-change"));
    }
    (picked ? name : gate.querySelector("[data-p]")).focus();
  }

  function lock() {
    clearSession();
    session = null;
    document.querySelectorAll(".tg-user").forEach((x) => x.remove());
    showGate();
  }

  /** "👤 name · profile  [נעילה]" in the page's top bar. */
  function addUserBar() {
    if (!session || document.querySelector(".tg-user")) return;
    const host = document.querySelector(".topbar .in") || document.querySelector("body > header");
    if (!host) return;
    const el = document.createElement("span");
    el.className = "tg-user";
    el.innerHTML = `<span class="tg-badge">👤 ${esc(session.name ? session.name + " · " : "")}${PROFILES[session.profile]}</span><button type="button" title="נעילת המערכת במחשב הזה">נעילה</button>`;
    el.querySelector("button").addEventListener("click", lock);
    host.appendChild(el);
  }

  // locking in one tab locks the others
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && !getSession() && session) {
      session = null;
      document.querySelectorAll(".tg-user").forEach((x) => x.remove());
      if (!document.getElementById("tg-gate")) showGate();
    }
  });

  function start() {
    if (session) addUserBar();
    else showGate();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.TachlesGate = { lock, session: () => session, PROFILES };
})();
