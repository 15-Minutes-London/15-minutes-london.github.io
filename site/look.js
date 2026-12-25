// Purpose: set light or dark, and the colours of the hexagons, before the page is drawn, so it does not flash
try { if (localStorage.getItem("fml-look") == "dark") document.documentElement.dataset.look = "dark"; } catch {}
try { const ramp = localStorage.getItem("fml-ramp"); if (ramp) document.documentElement.dataset.ramp = ramp; } catch {}
// If the page cannot load, the opening screen still goes away
setTimeout(() => document.getElementById("load")?.classList.add("done"), 5000);
