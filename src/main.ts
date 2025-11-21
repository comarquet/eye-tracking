import { loadCSVFromServer } from "./csv.js";
import { waitForImage } from "./canvasUtils.js";
import { renderHeatmap } from "./heatmap.js";
import { computeFixations, drawFixations } from "./fixations.js";
import { drawPolygonAOIs, computePolygonAOITimes, drawAOIHistogram } from "./aoi.js";
import { POLYGON_AOIS, SPATIAL_RADIUS_PX, MIN_DURATION_MS } from "./config.js";

async function main() {
  try {
    await Promise.all([
      waitForImage("stimulus-heat"),
      waitForImage("stimulus-fix"),
      waitForImage("stimulus-aoi"),
    ]);

    const points = await loadCSVFromServer("./data/gaze.csv");
    console.log("CSV chargé automatiquement :", points);

    renderHeatmap(points);

    const fixations = computeFixations(points, SPATIAL_RADIUS_PX, MIN_DURATION_MS);
    console.log("Fixations détectées :", fixations);
    drawFixations(fixations);

    drawPolygonAOIs(POLYGON_AOIS);

    const aoiTimes = computePolygonAOITimes(fixations, POLYGON_AOIS);
    console.log("Temps par AOI polygonale (ms) :", aoiTimes);

    drawAOIHistogram(aoiTimes);
  } catch (err) {
    console.error(err);
  }
}

main();