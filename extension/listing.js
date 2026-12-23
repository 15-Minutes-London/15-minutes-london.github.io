// Purpose: read the one room that is open, on its own page or as a pin on the map. Nothing is stored and nothing is sent online
const DISTRICT = /\b((?:EC|WC|SE|SW|NW|E|N|W|BR|CR|DA|EN|HA|IG|KT|RM|SM|TW|UB)\d{1,2}[A-Z]?)\b/;

// "£315 pw", "£1,250 pcm" or "£800 - £950 pcm", all as pounds a month
function monthly(text) {
  const perWeek = /\bpw\b/i.test(text);
  if (!perWeek && !/\bpcm\b/i.test(text)) return [];
  return [...text.matchAll(/£\s?([\d,]+)/g)]
    .map((m) => +m[1].replace(/,/g, ""))
    .map((amount) => Math.round(perWeek ? (amount * 52) / 12 : amount));
}

function readPage() {
  const code = [...document.scripts].map((s) => s.textContent).join("\n");
  const isListing = /page_name:\s*["']detail["']/.test(code) || /\/flatshare\/.+\/\d{5,}|flatshare_id=\d+/.test(location.href);
  if (!isListing) return null;
  const point = code.match(/location:\s*\{[^}]*?latitude:\s*["'](-?[\d.]+)["'],\s*longitude:\s*["'](-?[\d.]+)["']/);

  // "single room in Canada Water (SE16)"
  const about = document.querySelector('meta[name="description"]')?.content || "";
  const share = code.match(/share_title:\s*["']([^"']+)["']/)?.[1] || "";
  const district = (share + " " + about).match(DISTRICT)?.[1] || "";
  const area = share.match(/ in (.+?)\s*\(/)?.[1] || "";
  const rents = [...document.querySelectorAll('[class*="feature--price"] dt, [class*="feature--price"] dd')].flatMap((e) => monthly(e.textContent));

  const key = [...document.querySelectorAll("dt")].find((e) => /bills included/i.test(e.textContent));
  const answer = key?.nextElementSibling?.textContent.trim().toLowerCase() || "";
  const bills = answer.startsWith("yes") ? true : answer.startsWith("no") ? false : null;

  return { title: document.querySelector("h1")?.textContent.trim() || "", lat: point ? +point[1] : null, lon: point ? +point[2] : null, district, area, rents, bills };
}

// Map view: a click on a pin opens a small card inside the page
const onMap = () => !!document.querySelector("#search_map, #mount-search-map");
const pinCard = () => document.querySelector(".info-content");
function readPin() {
  const card = pinCard();
  if (!card) return { waiting: true };
  // map_pin.js answers at once by leaving the position on the page
  document.dispatchEvent(new Event("fml-pin"));
  const [lat, lon] = (document.documentElement.dataset.fmlPin || "").split(",").map(Number);
  const values = [...card.querySelectorAll("dd")].map((e) => e.textContent.trim());
  const title = card.querySelector("dd a")?.textContent.trim() || values[1] || "";
  return {
    title, lat: lat || null, lon: lon || null, area: "", district: title.match(DISTRICT)?.[1] || "",
    rents: values.flatMap(monthly), bills: null, note: "The map card does not say if bills are included, so open the ad to check.",
  };
}

const readRoom = () => (onMap() ? readPin() : readPage());
chrome.runtime.onMessage.addListener((message, sender, reply) => { if (message?.ask === "room") reply(readRoom()); });

// Tell the panel when another pin is chosen, because the page itself does not change
if (onMap()) {
  let shown = "", timer;
  const check = () => {
    const now = pinCard()?.textContent || "";
    if (now === shown) return;
    shown = now;
    // The panel may be closed, or the extension reloaded. Then nobody listens, and that is fine
    if (now) try { chrome.runtime.sendMessage({ changed: true }).catch(() => {}); } catch {}
  };
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(check, 150); }).observe(document.querySelector("#search_map, #mount-search-map"), { childList: true, subtree: true });
}
