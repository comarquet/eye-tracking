import { loadRawGazeData } from "./csv.js";
import { waitForImage, drawConvexHullForPoints, drawConvexHullForFixations } from "./canvasUtils.js";
import { renderHeatmap } from "./heatmap.js";
import {
  computeFixationsIDT,
  computeFixationsIVT,
  drawFixations,
  computeFixationStatistics,
  computeFirstFixation,
  computeTimeToFirstFixationPerAOI,
  computeFixationCountPerAOI
} from "./fixations.js";
import { drawPolygonAOIs, computePolygonAOITimes, drawAOIHistogram } from "./aoi.js";
import { POLYGON_AOIS_MAP } from "./config.js";
import {
  computeSaccades,
  computeScanpathMetrics,
  computeSpatialDistribution
} from "./statistics.js";
import { ParametersManager } from "./parametersManager.js";
import { ControlPanel } from "./controlPanel.js";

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

    const paramsManager = ParametersManager.getInstance();
    const params = paramsManager.getAll();

    renderHeatmap(points, params.heatmapRadius, params.heatmapSigma, params.heatmapGamma);

    const algorithmSelect = document.getElementById("algorithm-select") as HTMLSelectElement;
    const algorithm = algorithmSelect.value;

    let fixations;
    if (algorithm === "IVT") {
      fixations = computeFixationsIVT(points, params.velocityThresholdPxMs, params.minDurationMs);
    } else {
      fixations = computeFixationsIDT(points, params.spatialRadiusPx, params.minDurationMs);
    }

    drawFixations(fixations);
    drawConvexHullForPoints(points, fixations);
    drawConvexHullForFixations(fixations);

    const POLYGON_AOIS = POLYGON_AOIS_MAP[imageId] || [];
    
    drawPolygonAOIs(POLYGON_AOIS);

    const aoiTimes = computePolygonAOITimes(fixations, POLYGON_AOIS);

    const totalFixationTime = fixations.reduce(
      (sum, f) => sum + (f.endTime - f.startTime),
      0
    );

    drawAOIHistogram(aoiTimes, totalFixationTime);

    const saccades = computeSaccades(fixations);
    const fixStats = computeFixationStatistics(fixations);
    const scanpathMetrics = computeScanpathMetrics(fixations, saccades);
    const spatialDist = computeSpatialDistribution(fixations);
    const firstFix = computeFirstFixation(fixations, POLYGON_AOIS);
    const ttff = computeTimeToFirstFixationPerAOI(fixations, POLYGON_AOIS);
    const fixCount = computeFixationCountPerAOI(fixations, POLYGON_AOIS);

    // Affichage des métriques sur la page
    displayMetrics({
      saccades,
      fixStats,
      scanpathMetrics,
      spatialDist,
      firstFix,
      ttff,
      fixCount,
      aoiTimes,
      totalFixationTime
    });
  } catch (err) {
    console.error("Erreur lors du traitement de l'image:", err);
  }
}

function displayMetrics(data: any) {
  const metricsContainer = document.getElementById("metrics-display");
  if (!metricsContainer) return;

  const { saccades, fixStats, scanpathMetrics, spatialDist, firstFix, ttff, fixCount, aoiTimes, totalFixationTime } = data;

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
      <h3>Temps total de fixations</h3>
      <div class="value">${totalFixationTime.toFixed(0)} ms</div>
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
  const algorithmSelect = document.getElementById("algorithm-select") as HTMLSelectElement;

  // Initialiser le panneau de contrôle
  const controlPanel = new ControlPanel('control-panel-container');

  // Bouton toggle pour afficher/cacher le panneau
  const toggleButton = document.getElementById('toggle-panel');
  if (toggleButton) {
    toggleButton.addEventListener('click', () => {
      controlPanel.toggle();
    });
  }

  // S'abonner aux changements de paramètres
  const paramsManager = ParametersManager.getInstance();
  paramsManager.subscribe(async () => {
    const imageId = imageSelect.value;
    await processImage(imageId);
  });

  imageSelect.addEventListener("change", async () => {
    const imageId = imageSelect.value;
    await processImage(imageId);
  });

  algorithmSelect.addEventListener("change", async () => {
    const algorithm = algorithmSelect.value as 'IDT' | 'IVT';
    controlPanel.updateForAlgorithm(algorithm);

    const imageId = imageSelect.value;
    await processImage(imageId);
  });

  // Initialisation
  const initialAlgorithm = algorithmSelect.value as 'IDT' | 'IVT';
  controlPanel.updateForAlgorithm(initialAlgorithm);

  const initialImage = imageSelect.value;
  await processImage(initialImage);
}

main();