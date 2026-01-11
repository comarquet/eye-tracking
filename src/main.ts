import { loadRawGazeData } from "./csv.js";
import { waitForImage } from "./canvasUtils.js";
import { renderHeatmap } from "./heatmap.js";
import { computeFixations, drawFixations } from "./fixations.js";
import { drawPolygonAOIs, computePolygonAOITimes, drawAOIHistogram } from "./aoi.js";
import { POLYGON_AOIS_MAP, SPATIAL_RADIUS_PX, MIN_DURATION_MS } from "./config.js";
import {
  computeSaccades,
  computeFixationStatistics,
  computeScanpathMetrics,
  computeSpatialDistribution,
  computeFirstFixation,
  computeTimeToFirstFixationPerAOI,
  computeFixationCountPerAOI
} from "./statistics.js";

async function processImage(imageId: string) {
  try {
    const imagePath = `./images/${imageId}.jpeg`;
    const rawDataPath = `./data/${imageId}_raw.csv`;

    const stimulusFix = document.getElementById("stimulus-fix") as HTMLImageElement;
    const stimulusHeat = document.getElementById("stimulus-heat") as HTMLImageElement;

    stimulusFix.src = imagePath;
    stimulusHeat.src = imagePath;

    await Promise.all([
      waitForImage("stimulus-heat"),
      waitForImage("stimulus-fix"),
    ]);

    const points = await loadRawGazeData(rawDataPath);
    console.log("Données brutes chargées :", points);

    renderHeatmap(points);

    const fixations = computeFixations(points, SPATIAL_RADIUS_PX, MIN_DURATION_MS);
    console.log("Fixations détectées par l'algorithme :", fixations);
    drawFixations(fixations);

    const POLYGON_AOIS = POLYGON_AOIS_MAP[imageId] || [];
    
    drawPolygonAOIs(POLYGON_AOIS);

    const aoiTimes = computePolygonAOITimes(fixations, POLYGON_AOIS);
    console.log("Temps par AOI polygonale (ms) :", aoiTimes);

    const totalFixationTime = fixations.reduce(
      (sum, f) => sum + (f.endTime - f.startTime),
      0
    );

    drawAOIHistogram(aoiTimes, totalFixationTime);

    // ========================================================================
    // NOUVELLES ANALYSES STATISTIQUES
    // ========================================================================

    // Détection des saccades
    const saccades = computeSaccades(fixations);
    console.log("\n=== Analyse des saccades ===");
    console.log(`Nombre de saccades : ${saccades.length}`);
    if (saccades.length > 0) {
      console.log(`Distance moyenne : ${(saccades.reduce((s, a) => s + a.distance, 0) / saccades.length).toFixed(2)} px`);
      console.log(`Vitesse moyenne : ${(saccades.reduce((s, a) => s + a.velocity, 0) / saccades.length).toFixed(4)} px/ms`);
    }

    // Statistiques sur les fixations
    const fixStats = computeFixationStatistics(fixations);
    console.log("\n=== Statistiques des fixations ===");
    console.log(`Nombre de fixations : ${fixStats.count}`);
    console.log(`Durée moyenne : ${fixStats.meanDuration.toFixed(2)} ms`);
    console.log(`Durée médiane : ${fixStats.medianDuration.toFixed(2)} ms`);
    console.log(`Écart-type : ${fixStats.stdDevDuration.toFixed(2)} ms`);
    console.log(`Min / Max : ${fixStats.minDuration.toFixed(2)} ms / ${fixStats.maxDuration.toFixed(2)} ms`);

    // Métriques du scanpath
    const scanpathMetrics = computeScanpathMetrics(fixations, saccades);
    console.log("\n=== Métriques du scanpath ===");
    console.log(`Longueur totale : ${scanpathMetrics.totalLength.toFixed(2)} px`);
    console.log(`Aire de l'enveloppe convexe : ${scanpathMetrics.convexHullArea.toFixed(2)} px²`);
    console.log(`Longueur moyenne des saccades : ${scanpathMetrics.meanSaccadeLength.toFixed(2)} px`);
    console.log(`Vitesse moyenne des saccades : ${scanpathMetrics.meanSaccadeVelocity.toFixed(4)} px/ms`);
    console.log(`Ratio fixation/saccade : ${scanpathMetrics.fixationToSaccadeRatio.toFixed(2)}`);

    // Distribution spatiale
    const spatialDist = computeSpatialDistribution(fixations);
    console.log("\n=== Distribution spatiale ===");
    console.log(`Centre de gravité : (${spatialDist.centerOfGravity.x.toFixed(2)}, ${spatialDist.centerOfGravity.y.toFixed(2)})`);
    console.log(`Dispersion : ${spatialDist.dispersion.toFixed(2)} px`);
    console.log(`Surface explorée : ${spatialDist.coverage.toFixed(2)} px²`);

    // Première fixation
    const firstFix = computeFirstFixation(fixations, POLYGON_AOIS);
    console.log("\n=== Première fixation ===");
    if (firstFix.fixation) {
      console.log(`Position : (${firstFix.fixation.x.toFixed(2)}, ${firstFix.fixation.y.toFixed(2)})`);
      console.log(`Latence : ${firstFix.latency.toFixed(2)} ms`);
      console.log(`AOI : ${firstFix.aoiId || "Aucune"}`);
    }

    // Temps jusqu'à la première fixation par AOI
    const ttff = computeTimeToFirstFixationPerAOI(fixations, POLYGON_AOIS);
    console.log("\n=== Temps jusqu'à la première fixation (TTFF) par AOI ===");
    for (const [aoiId, time] of Object.entries(ttff)) {
      console.log(`${aoiId} : ${time !== null ? time.toFixed(2) + " ms" : "Jamais fixé"}`);
    }

    // Nombre de fixations par AOI
    const fixCount = computeFixationCountPerAOI(fixations, POLYGON_AOIS);
    console.log("\n=== Nombre de fixations par AOI ===");
    for (const [aoiId, count] of Object.entries(fixCount)) {
      console.log(`${aoiId} : ${count} fixations`);
    }

    // Affichage des métriques sur la page
    displayMetrics({
      saccades,
      fixStats,
      scanpathMetrics,
      spatialDist,
      firstFix,
      ttff,
      fixCount,
      aoiTimes
    });
  } catch (err) {
    console.error("Erreur lors du traitement de l'image:", err);
  }
}

function displayMetrics(data: any) {
  const metricsContainer = document.getElementById("metrics-display");
  if (!metricsContainer) return;

  const { saccades, fixStats, scanpathMetrics, spatialDist, firstFix, ttff, fixCount, aoiTimes } = data;

  const avgSaccadeDist = saccades.length > 0 
    ? (saccades.reduce((s: number, a: any) => s + a.distance, 0) / saccades.length).toFixed(2)
    : '0';
  const avgSaccadeVel = saccades.length > 0 
    ? (saccades.reduce((s: number, a: any) => s + a.velocity, 0) / saccades.length).toFixed(4)
    : '0';

  let aoiTimesHTML = '';
  for (const [aoiId, time] of Object.entries(aoiTimes)) {
    aoiTimesHTML += `
      <div class="metric-card">
        <h3>Temps ${aoiId}</h3>
        <div class="value">${(time as number).toFixed(0)} ms</div>
      </div>
    `;
  }

  let ttffHTML = '';
  for (const [aoiId, time] of Object.entries(ttff)) {
    ttffHTML += `
      <div class="metric-card">
        <h3>TTFF ${aoiId}</h3>
        <div class="value">${time !== null ? (time as number).toFixed(0) + ' ms' : 'Jamais'}</div>
      </div>
    `;
  }

  let fixCountHTML = '';
  for (const [aoiId, count] of Object.entries(fixCount)) {
    fixCountHTML += `
      <div class="metric-card">
        <h3>Fixations ${aoiId}</h3>
        <div class="value">${count}</div>
      </div>
    `;
  }

  metricsContainer.innerHTML = `
    <div class="metric-card">
      <h3>Nombre de fixations</h3>
      <div class="value">${fixStats.count}</div>
    </div>
    <div class="metric-card">
      <h3>Durée moyenne fixations</h3>
      <div class="value">${fixStats.meanDuration.toFixed(0)} ms</div>
    </div>
    <div class="metric-card">
      <h3>Durée médiane fixations</h3>
      <div class="value">${fixStats.medianDuration.toFixed(0)} ms</div>
    </div>
    <div class="metric-card">
      <h3>Nombre de saccades</h3>
      <div class="value">${saccades.length}</div>
    </div>
    <div class="metric-card">
      <h3>Distance moyenne saccades</h3>
      <div class="value">${avgSaccadeDist} px</div>
    </div>
    <div class="metric-card">
      <h3>Vitesse moyenne saccades</h3>
      <div class="value">${avgSaccadeVel} px/ms</div>
    </div>
    <div class="metric-card">
      <h3>Longueur totale scanpath</h3>
      <div class="value">${scanpathMetrics.totalLength.toFixed(0)} px</div>
    </div>
    <div class="metric-card">
      <h3>Surface explorée</h3>
      <div class="value">${scanpathMetrics.convexHullArea.toFixed(0)} px²</div>
    </div>
    <div class="metric-card">
      <h3>Dispersion spatiale</h3>
      <div class="value">${spatialDist.dispersion.toFixed(0)} px</div>
    </div>
    <div class="metric-card">
      <h3>Centre de gravité</h3>
      <div class="value">(${spatialDist.centerOfGravity.x.toFixed(0)}, ${spatialDist.centerOfGravity.y.toFixed(0)})</div>
    </div>
    ${aoiTimesHTML}
    ${ttffHTML}
    ${fixCountHTML}
  `;
}

async function main() {
  const imageSelect = document.getElementById("image-select") as HTMLSelectElement;

  imageSelect.addEventListener("change", async () => {
    const imageId = imageSelect.value;
    console.log(`\n\n======== Analyse de l'image: ${imageId} ========\n`);
    await processImage(imageId);
  });

  const initialImage = imageSelect.value;
  console.log(`\n\n======== Analyse initiale de l'image: ${initialImage} ========\n`);
  await processImage(initialImage);
}

main();