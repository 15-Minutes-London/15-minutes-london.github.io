// Purpose: say where the pin selected on the SpareRoom map is. It runs beside their map, and only answers listing.js
document.addEventListener("fml-pin", () => {
  const maps = window.mapkit?.maps || [];
  const pin = maps.map((map) => map.selectedAnnotation).find(Boolean);
  document.documentElement.dataset.fmlPin = pin ? `${pin.coordinate.latitude},${pin.coordinate.longitude}` : "";
});
