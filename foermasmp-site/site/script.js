const SERVER_IP = "foermasmp.trcsh.playit.plus";
const LAUNCH = new Date("2026-12-18T19:00:00+01:00").getTime();
const STATUS_URL = "status.json";
const STATUS_REFRESH_MS = 30000;
const STATUS_MAX_AGE_S = 120;

const copyBtn = document.getElementById("copy-btn");
copyBtn.addEventListener("click", async () => {
  let ok = false;
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
    await navigator.clipboard.writeText(SERVER_IP);
    ok = true;
  } catch {
    const ip = document.getElementById("server-ip");
    const range = document.createRange();
    range.selectNodeContents(ip);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  copyBtn.textContent = ok ? "Kopiert" : "Manuell kopieren";
  copyBtn.classList.toggle("is-done", ok);
  setTimeout(() => { copyBtn.textContent = "IP kopieren"; copyBtn.classList.remove("is-done"); }, 1800);
});

(function () {
  const el = unit => document.querySelector(`[data-unit="${unit}"]`);
  const units = { d: el("days"), h: el("hours"), m: el("minutes"), s: el("seconds") };
  const grid = document.getElementById("countdown");
  const done = document.getElementById("countdown-done");
  const pad = n => String(n).padStart(2, "0");
  let timer;

  function tick() {
    const diff = LAUNCH - Date.now();
    if (diff <= 0) {
      grid.hidden = true;
      done.hidden = false;
      clearInterval(timer);
      return;
    }
    const s = Math.floor(diff / 1000);
    units.d.textContent = pad(Math.floor(s / 86400));
    units.h.textContent = pad(Math.floor((s % 86400) / 3600));
    units.m.textContent = pad(Math.floor((s % 3600) / 60));
    units.s.textContent = pad(s % 60);
  }
  tick();
  timer = setInterval(tick, 1000);
})();

(function () {
  const box = document.getElementById("status");
  const text = document.getElementById("status-text");
  const players = document.getElementById("status-players");

  function show(online, data) {
    box.dataset.state = online ? "online" : "offline";
    text.textContent = online ? "Online" : "Offline";
    if (online) {
      const n = data.players_online ?? 0;
      const max = data.players_max ?? "?";
      players.textContent = `${n}/${max} Spieler`;
    } else {
      players.textContent = "";
    }
  }

  async function load() {
    try {
      const res = await fetch(`${STATUS_URL}?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      const age = Date.now() / 1000 - (data.checked_at || 0);
      show(Boolean(data.online) && age < STATUS_MAX_AGE_S, data);
    } catch {
      show(false, {});
    }
  }
  load();
  setInterval(load, STATUS_REFRESH_MS);
})();
