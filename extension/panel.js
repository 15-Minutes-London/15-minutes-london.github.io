// Purpose: ask the open tab for its listing and hand it to the map
const card = document.getElementById("room");
// The panel is narrow, so the legend and the details go below the map instead of on top of it
document.querySelector(".map").after(document.querySelector(".key"), document.getElementById("sel"));

async function ask() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let room = null;
  // Other websites have no reader, so the message fails there and the card shows the hint
  try { room = await chrome.tabs.sendMessage(tab.id, { ask: "room" }); } catch {}
  // On the map with no pin open, the last room stays until another one is chosen
  if (room?.waiting) { if (JSON.parse(card.dataset.last || "null")?.lat) return; room = null; }
  const same = JSON.stringify(room) === card.dataset.last;
  card.dataset.last = JSON.stringify(room);
  if (!same) window.fml.room(room);
}
chrome.tabs.onActivated.addListener(ask);
chrome.tabs.onUpdated.addListener((id, change, tab) => { if (change.status === "complete" && tab.active) ask(); });
chrome.runtime.onMessage.addListener((message, sender) => { if (message?.changed && sender.tab?.active) ask(); });
ask();
