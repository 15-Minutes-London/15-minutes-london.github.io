// Purpose: small helpers around the map: hints on buttons, the legend that shrinks to a bubble, and the tutorial of the first visit
{
const $ = (id) => document.getElementById(id), calm = matchMedia("(prefers-reduced-motion: reduce)").matches, panel = document.documentElement.classList.contains("panel");
const kept = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

/* Hints: any element with data-tip shows its text when the mouse, the keyboard or a finger is on it */
const tip = document.createElement("div"); tip.id = "hint"; tip.setAttribute("role", "tooltip"); document.body.append(tip);
let tipTimer;
function showTip(e, stay) {
  const b = e?.closest?.("[data-tip]"); clearTimeout(tipTimer); if (!b) return tip.classList.remove("on");
  tip.textContent = b.dataset.tip; const r = b.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, x = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2)), below = r.bottom + h + 14 < innerHeight;
  tip.style.left = x + "px"; tip.style.top = (below ? r.bottom + 10 : r.top - h - 10) + "px"; tip.style.setProperty("--x", r.left + r.width / 2 - x + "px"); tip.dataset.side = below ? "below" : "above"; tip.classList.add("on");
  if (stay) tipTimer = setTimeout(() => showTip(null), stay);
}
addEventListener("pointerover", (e) => e.pointerType == "mouse" && showTip(e.target));
addEventListener("pointerup", (e) => { if (e.pointerType == "mouse" || !e.target.closest) return; const b = e.target.closest("[data-tip]:not(#askOpen,#again,[data-m])"), group = b?.parentElement, at = b && [...group.children].indexOf(b); setTimeout(() => showTip(group?.children[at], 5000), 60); });
addEventListener("focusin", (e) => e.target.matches(":focus-visible") && showTip(e.target)); addEventListener("focusout", () => showTip(null));
addEventListener("scroll", () => showTip(null), true); addEventListener("keydown", (e) => e.key == "Escape" && showTip(null));

$("askOpen").addEventListener("click", () => showTip(null)); $("rows").addEventListener("click", () => showTip(null));

/* The survey button pulses every ten seconds until it is pressed once. After the mouse passes over it, it waits thirty */
const find = $("askOpen"); let findTimer;
function pulseIn(seconds) {
  clearTimeout(findTimer); if (panel || kept.get("fml-home")) return;
  findTimer = setTimeout(() => { if (!tour && !find.matches(":hover")) find.classList.add("pulse"); pulseIn(10); }, seconds * 1000);
}
find.addEventListener("animationend", (e) => e.animationName == "pulse" && find.classList.remove("pulse"));
find.addEventListener("pointerenter", (e) => { if (e.pointerType == "mouse") { find.classList.remove("pulse"); clearTimeout(findTimer); } });
find.addEventListener("pointerleave", (e) => e.pointerType == "mouse" && pulseIn(30));
find.addEventListener("click", () => { kept.set("fml-home", "used"); clearTimeout(findTimer); find.classList.remove("pulse"); });

/* Legend: ten seconds after the page opens it shrinks to a bubble. Once someone opens it again it stays open */
const key = document.querySelector(".key"); let keyTimer;
function legend(small) {
  clearTimeout(keyTimer); if (small == key.classList.contains("small")) return;
  const size = () => { const r = key.getBoundingClientRect(); return { width: r.width + "px", height: r.height + "px", borderRadius: getComputedStyle(key).borderRadius }; }, from = size();
  key.classList.toggle("small", small); if (!calm) key.animate([from, size()], { duration: 420, easing: "cubic-bezier(.3,.9,.3,1)" });
}
function shrinkSoon(wait = 10000) {
  if (panel || kept.get("fml-key") == "open") return; clearTimeout(keyTimer);
  // Nobody loses it while using it
  keyTimer = setTimeout(() => (key.matches(":hover") || key.contains(document.activeElement) ? shrinkSoon(3000) : legend(true)), wait);
}
$("keySmall").onclick = () => { legend(true); $("keyOpen").focus({ preventScroll: true }); };
$("keyOpen").onclick = () => { legend(false); kept.set("fml-key", "open"); $("keySmall").focus({ preventScroll: true }); };

/* Student housing: ten seconds after the page opens, or after a press, only the house and the switch stay. The mouse opens it */
const housing = $("hallSwitch"); let housingTimer;
function housingIn() { clearTimeout(housingTimer); housing.classList.remove("small"); if (!panel) housingTimer = setTimeout(() => housing.classList.add("small"), 10000); }
housing.addEventListener("click", housingIn);

/* The note about the areas: whole for fifteen seconds, then only the number. The mouse, or a tap, opens it for fifteen more */
const areas = $("tip"); let areasTimer;
function note(small) {
  clearTimeout(areasTimer); if (small == areas.classList.contains("small")) return;
  const text = $("count"), size = () => ({ width: areas.offsetWidth + "px", height: areas.offsetHeight + "px" }), from = size(); areas.classList.toggle("small", small); const to = size(); if (calm) return;
  if (!small) text.style.width = text.offsetWidth + "px";
  areas.animate([from, to], { duration: 320, easing: "cubic-bezier(.3,.9,.3,1)" }).onfinish = () => (text.style.width = "");
}
function noteIn(wait = 15000) { note(false); if (panel) return; areasTimer = setTimeout(() => (areas.matches(":hover") ? noteIn(3000) : note(true)), wait); }
areas.addEventListener("pointerenter", (e) => e.pointerType == "mouse" && noteIn());
areas.addEventListener("click", (e) => (e.target.id == "tipSmall" ? note(true) : areas.classList.contains("small") && noteIn()));

// All three start counting when the page is ready, or when the tutorial ends
function quiet() { shrinkSoon(); housingIn(); noteIn(); }

/* Tutorial of the first visit. Each step: what to light up, and what to say */
const STEPS = [
  [[], "Welcome to 15 minute London", "A platform to help you find your next ideal living space!", "For now, the default parameters are the creator's set, “Coffee and Cycling”."],
  [[".where"], "Where do you go?", "First, select where you would like to go, your main commuting place (e.g. uni, work)."],
  [[".card.rent"], "Your rent", "Select the rent that you would like to pay."],
  [["#d-bike", "#d-transit", "#d-walk"], "Your commute", "Here you can select how long you would like your commute to be, by bike, by public transport or on foot."],
  [["#d-city"], "Your 15 minute city", "This is where you select the ideal attributes of your living place. Prioritise the things you want within a 15 minute walk of your home."],
];
let step = -1, tour = null;
const targets = () => STEPS[step][0].map((q) => document.querySelector(q));
function place() {
  if (!tour) return; const hole = tour.querySelector(".hole"), box = tour.querySelector(".say"), arrow = tour.querySelector(".arrow"), list = targets(), w = box.offsetWidth, h = box.offsetHeight, put = (e, x, y) => { e.style.left = x + "px"; e.style.top = y + "px"; };
  arrow.hidden = !list.length;
  if (!list.length) { hole.style.width = hole.style.height = "0px"; put(hole, innerWidth / 2, innerHeight / 2); return put(box, (innerWidth - w) / 2, (innerHeight - h) / 2); }
  const r = list.map((e) => e.getBoundingClientRect()), a = Math.min(...r.map((q) => q.left)) - 8, b = Math.min(...r.map((q) => q.top)) - 8, c = Math.max(...r.map((q) => q.right)) + 8, d = Math.max(...r.map((q) => q.bottom)) + 8, x = (a + c) / 2, y = (b + d) / 2;
  put(hole, a, b); hole.style.width = c - a + "px"; hole.style.height = d - b + "px";
  const fit = (v, size, all) => Math.max(12, Math.min(all - size - 12, v)), side = c + 76 + w < innerWidth ? "right" : d + 76 + h < innerHeight ? "below" : "above"; arrow.dataset.side = side;
  if (side == "right") { put(arrow, c + 12, y - 24); put(box, c + 72, fit(y - h / 2, h, innerHeight)); }
  if (side == "below") { put(arrow, x - 24, d + 10); put(box, fit(x - w / 2, w, innerWidth), d + 68); }
  if (side == "above") { put(arrow, x - 24, b - 58); put(box, fit(x - w / 2, w, innerWidth), Math.max(12, b - 68 - h)); }
}
function go(n) {
  if (n < 0) return; if (n >= STEPS.length) return finish(); step = n;
  const [, title, text, soft] = STEPS[n], last = n == STEPS.length - 1, box = tour.querySelector(".say"), list = targets();
  if (list.length) { const top = Math.min(...list.map((e) => e.getBoundingClientRect().top)), end = Math.max(...list.map((e) => e.getBoundingClientRect().bottom)); if (top < 70 || end > innerHeight - (innerWidth < 900 ? 260 : 20)) scrollBy({ top: top - (innerWidth < 900 ? 24 : Math.max(24, (innerHeight - end + top) / 2)), behavior: "instant" }); }
  box.innerHTML = `<h2 id="tourH">${title}</h2><p id="tourP">${text}</p>${soft ? `<p class="soft" id="tourS">${soft}</p>` : ""}<div><button type="button" class="skip">${last ? "" : "Skip tutorial"}</button><span>${n + 1}/${STEPS.length}</span><button type="button" class="btn go">${last ? "Start" : "Next"}</button></div>`;
  box.querySelector(".skip").hidden = last; place(); box.querySelector(".go").focus({ preventScroll: true });
}
function onKey(e) {
  if (["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
  const skip = tour.querySelector(".skip"), next = tour.querySelector(".go"); e.preventDefault(); e.stopPropagation();
  if (e.key == "Tab") return (document.activeElement == next && !skip.hidden ? skip : next).focus();
  if (e.key == "Escape" || (document.activeElement == skip && ["Enter", " "].includes(e.key))) return finish();
  if (!e.repeat) go(step + (e.key == "ArrowLeft" ? -1 : 1));
}
function finish() {
  if (!tour) return; const old = tour; tour = null; kept.set("fml-tour", "seen"); removeEventListener("keydown", onKey, true); removeEventListener("resize", place); removeEventListener("scroll", place, true);
  old.classList.add("end"); setTimeout(() => old.remove(), calm ? 0 : 300); quiet();
}
function start() {
  if (tour) return; for (const t of [keyTimer, housingTimer, areasTimer]) clearTimeout(t); housing.classList.remove("small"); areas.classList.remove("small"); tour = document.createElement("div"); tour.id = "tour"; tour.setAttribute("role", "dialog"); tour.setAttribute("aria-modal", "true"); tour.setAttribute("aria-labelledby", "tourH"); tour.setAttribute("aria-describedby", "tourP tourS");
  tour.innerHTML = '<div class="hole"></div><div class="arrow"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M20 8 5 24l15 16M6 24h37"/></svg></div><div class="say"></div>'; document.body.append(tour);
  tour.onclick = (e) => (e.target.closest(".skip") ? finish() : go(step + 1));
  addEventListener("keydown", onKey, true); addEventListener("resize", place); addEventListener("scroll", place, true); go(0);
}
// The book in the corner plays it again from the beginning, with the dropdowns closed. The person's own choices stay
$("again").onclick = () => { showTip(null); $("tab-map").click(); document.querySelectorAll("details.card[open]").forEach((d) => (d.open = false)); scrollTo(0, 0); start(); };
/* Start from zero, in How it works. The first press asks, the second one forgets everything except fml-mine, which knows the entries of What I pay that are theirs */
const reset = $("reset"); let resetTimer;
reset.onclick = () => {
  if (!reset.classList.contains("sure")) { reset.classList.add("sure"); reset.textContent = "Press again to restart"; resetTimer = setTimeout(() => { reset.classList.remove("sure"); reset.textContent = "Restart the site"; }, 5000); return; }
  clearTimeout(resetTimer);
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("fml-") && k != "fml-mine") localStorage.removeItem(k); } catch {}
  history.replaceState(null, "", location.pathname + location.search); location.reload();
};
// After the opening. Someone who arrives on another tab gets the tutorial when they open the map
document.addEventListener("fml:ready", () => {
  pulseIn(10);
  if (panel) return; if (kept.get("fml-tour")) return quiet();
  if (!$("map-page").hidden) start(); else $("tab-map").addEventListener("click", start, { once: true });
});
}
