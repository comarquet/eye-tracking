import { loadRawGazeData } from "./csv.js";
import { waitForImage, drawConvexHullForPoints, drawConvexHullForFixations } from "./canvasUtils.js";
import { renderHeatmap } from "./heatmap.js";
import {
  computeFixationsIDT,
  computeFixationsIVT,
  computeFixationsHMM,
  drawFixations,
  computeFixationStatistics,
  computeFirstFixation,
  computeTimeToFirstFixationPerAOI,
  computeFixationCountPerAOI
} from "./fixations.js";
import { drawPolygonAOIs, computePolygonAOITimes, drawAOIHistogram } from "./aoi.js";
import { POLYGON_AOIS_MAP } from "./config.js";
import { detectAutoAOIs, drawAutoAOIs, computeTimeToFirstFixationForAutoAOI, computeAutoAOITimes } from "./clustering.js";
import {
  computeSaccades,
  computeScanpathMetrics,
  computeSpatialDistribution
} from "./statistics.js";
import { ParametersManager } from "./parametersManager.js";
import { ControlPanel } from "./controlPanel.js";
import { buildExportData, downloadJson, generateFilename } from "./export.js";
import type { PolygonAOI } from "./types.js";

// Variables pour stocker les données d'export
let lastComputedMetrics: any = null;
let currentImageId: string = '';
let currentAlgorithm: string = 'IDT';
let controlPanelInstance: ControlPanel | null = null;

/**
 * Renomme les AOI prédéterminées en AOIp1, AOIp2, etc.
 */
function renamePredefinedAOIs(aois: PolygonAOI[]): PolygonAOI[] {
  return aois.map((aoi, index) => ({
    ...aoi,
    id: `AOIp${index + 1}`
  }));
}

async function processImage(imageId: string) {
  try {
    currentImageId = imageId;
    const algorithmSelect = document.getElementById("algorithm-select") as HTMLSelectElement;
    currentAlgorithm = algorithmSelect.value;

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

    const algorithm = currentAlgorithm;

    let fixations;
    if (algorithm === "IVT") {
      fixations = computeFixationsIVT(points, params.velocityThresholdPxMs, params.minDurationMs);
    } else if (algorithm === "HMM") {
      fixations = computeFixationsHMM(points, params.hmmVelocityMin, params.hmmVelocityMax, params.minDurationMs, params.hmmIterations, params.hmmRestarts);
    } else {
      fixations = computeFixationsIDT(points, params.spatialRadiusPx, params.minDurationMs);
    }

    drawFixations(fixations);
    drawConvexHullForPoints(points, fixations);
    drawConvexHullForFixations(fixations);

    const POLYGON_AOIS = renamePredefinedAOIs(POLYGON_AOIS_MAP[imageId] || []);

    // Toujours nettoyer les canvas AOI au début
    const canvasIds = ["aoi-fix", "aoi-heat"];
    canvasIds.forEach(canvasId => {
      const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
    });

    // Dessiner les AOI prédéterminées si activées
    if (params.predefinedAoiEnabled) {
      drawPolygonAOIs(POLYGON_AOIS);
    }

    // Détection automatique des AOI si activée
    let autoAOIs: ReturnType<typeof detectAutoAOIs> = [];
    if (params.autoAoiEnabled) {
      autoAOIs = detectAutoAOIs(
        fixations,
        params.dbscanEpsilon,
        params.dbscanMinPoints,
        params.aoiPadding
      );
      // Dessiner sur les deux canvas (fixations et heatmap)
      drawAutoAOIs(autoAOIs, "aoi-fix", "stimulus-fix");
      drawAutoAOIs(autoAOIs, "aoi-heat", "stimulus-heat");
    }

    const aoiTimes = params.predefinedAoiEnabled ? computePolygonAOITimes(fixations, POLYGON_AOIS) : {};

    const totalFixationTime = fixations.reduce(
      (sum, f) => sum + (f.endTime - f.startTime),
      0
    );

    if (params.predefinedAoiEnabled) {
      drawAOIHistogram(aoiTimes, totalFixationTime);
    }

    const saccades = computeSaccades(fixations);
    const fixStats = computeFixationStatistics(fixations);
    const scanpathMetrics = computeScanpathMetrics(fixations, saccades);
    const spatialDist = computeSpatialDistribution(fixations);
    const firstFix = params.predefinedAoiEnabled ? computeFirstFixation(fixations, POLYGON_AOIS) : { fixation: fixations[0] || null, aoiId: null, latency: fixations[0]?.startTime || 0 };
    const ttff = params.predefinedAoiEnabled ? computeTimeToFirstFixationPerAOI(fixations, POLYGON_AOIS) : {};
    const fixCount = params.predefinedAoiEnabled ? computeFixationCountPerAOI(fixations, POLYGON_AOIS) : {};

    // Calculer les métriques pour les AOI automatiques
    const autoAoiTtff = params.autoAoiEnabled && autoAOIs.length > 0 ? computeTimeToFirstFixationForAutoAOI(fixations, autoAOIs) : {};
    const autoAoiTimes = params.autoAoiEnabled && autoAOIs.length > 0 ? computeAutoAOITimes(fixations, autoAOIs) : {};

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
      totalFixationTime,
      fixations,
      autoAOIs,
      autoAoiTtff,
      autoAoiTimes,
      predefinedAoiEnabled: params.predefinedAoiEnabled,
      autoAoiEnabled: params.autoAoiEnabled
    });
  } catch (err) {
    console.error("Erreur lors du traitement de l'image:", err);
  }
}

function displayMetrics(data: any) {
  // Stocker les métriques pour l'export
  lastComputedMetrics = data;

  // Activer le bouton d'export
  if (controlPanelInstance) {
    controlPanelInstance.setExportEnabled(true);
  }

  const aoiMetricsContainer = document.getElementById("aoi-metrics-display");
  const generalMetricsContainer = document.getElementById("general-metrics-display");
  const aoiMetricsSection = document.getElementById("aoi-metrics-section");

  if (!aoiMetricsContainer || !generalMetricsContainer) return;

  const { saccades, fixStats, scanpathMetrics, spatialDist, firstFix, ttff, fixCount, aoiTimes, totalFixationTime, fixations, autoAOIs, autoAoiTtff, autoAoiTimes, predefinedAoiEnabled, autoAoiEnabled } = data;

  const avgSaccadeDist = saccades.length > 0
    ? (saccades.reduce((s: number, a: any) => s + a.distance, 0) / saccades.length).toFixed(2)
    : '0';
  const avgSaccadeVel = saccades.length > 0
    ? (saccades.reduce((s: number, a: any) => s + a.velocity, 0) / saccades.length).toFixed(4)
    : '0';

  // Vérifier si des AOI sont actives
  const hasPredefinedAOI = predefinedAoiEnabled && Object.keys(aoiTimes).length > 0;
  const hasAutoAOI = autoAoiEnabled && autoAOIs && autoAOIs.length > 0;
  const hasAnyAOI = hasPredefinedAOI || hasAutoAOI;

  // Afficher/masquer la section AOI
  if (aoiMetricsSection) {
    aoiMetricsSection.style.display = hasAnyAOI ? 'block' : 'none';
  }

  // Nettoyer le conteneur des histogrammes AOI
  const aoiHistogramsContainer = document.getElementById('aoi-histograms');
  if (aoiHistogramsContainer) {
    aoiHistogramsContainer.innerHTML = '';
  }

  // Métriques AOI prédéterminées
  let predefinedAoiMetricsHTML = '';
  if (hasPredefinedAOI) {
    const totalAOIFixations = Object.values(fixCount).reduce((sum: number, count) => sum + (count as number), 0);
    const totalAOITime = Object.values(aoiTimes).reduce((sum: number, time) => sum + (time as number), 0);
    const avgAOITime = totalAOIFixations > 0 ? totalAOITime / totalAOIFixations : 0;

    const aoiIds = Object.keys(aoiTimes);

    predefinedAoiMetricsHTML = `
      <div style="grid-column: 1 / -1;">
        <h3 style="margin-top: 0; margin-bottom: 15px; border-bottom: 2px solid #28a745; padding-bottom: 10px;">
          AOI prédéterminées
        </h3>
        <div style="overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; background: white; border: 1px solid #ddd; border-radius: 5px;">
            <thead style="background-color: #28a745; color: white;">
              <tr>
                <th style="padding: 12px; text-align: left; border: 1px solid #ddd;">Métrique</th>
                ${aoiIds.map(id => `<th style="padding: 12px; text-align: center; border: 1px solid #ddd;">${id}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              <tr style="background-color: #f8f9fa;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Nombre de fixations</td>
                ${aoiIds.map(id => `<td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${fixCount[id]}</td>`).join('')}
              </tr>
              <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Temps total (ms)</td>
                ${aoiIds.map(id => `<td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${(aoiTimes[id] as number).toFixed(0)}</td>`).join('')}
              </tr>
              <tr style="background-color: #f8f9fa;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">TTFF (ms)</td>
                ${aoiIds.map(id => `<td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${ttff[id] !== null ? (ttff[id] as number).toFixed(0) : 'Jamais'}</td>`).join('')}
              </tr>
              <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Temps moyen par fixation (ms)</td>
                ${aoiIds.map(id => {
                  const count = fixCount[id] as number;
                  const avgTime = count > 0 ? ((aoiTimes[id] as number) / count).toFixed(0) : '0';
                  return `<td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${avgTime}</td>`;
                }).join('')}
              </tr>
            </tbody>
          </table>
          <div style="margin-top: 10px; padding: 10px; background: #f8f9fa; border-radius: 5px;">
            <strong>Totaux:</strong> ${totalAOIFixations} fixations | ${totalAOITime.toFixed(0)} ms total | ${avgAOITime.toFixed(0)} ms/fixation en moyenne
          </div>
        </div>
      </div>
    `;
  }

  // Métriques AOI automatiques
  let autoAoiMetricsHTML = '';
  if (hasAutoAOI) {
    const aoiIds = autoAOIs.map((aoi: any) => aoi.id);
    const totalAutoAOIFixations = autoAOIs.reduce((sum: number, aoi: any) => sum + aoi.fixationCount, 0);
    const totalAutoAOITime = Object.values(autoAoiTimes).reduce((sum: number, time) => sum + (time as number), 0);
    const avgAutoAOITime = totalAutoAOIFixations > 0 ? totalAutoAOITime / totalAutoAOIFixations : 0;

    autoAoiMetricsHTML = `
      <div style="grid-column: 1 / -1;">
        <h3 style="margin-top: ${hasPredefinedAOI ? '30px' : '0'}; margin-bottom: 15px; border-bottom: 2px solid #007bff; padding-bottom: 10px;">
          AOI automatiques (${autoAOIs.length} détectée${autoAOIs.length > 1 ? 's' : ''})
        </h3>
        <div style="overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; background: white; border: 1px solid #ddd; border-radius: 5px;">
            <thead style="background-color: #007bff; color: white;">
              <tr>
                <th style="padding: 12px; text-align: left; border: 1px solid #ddd;">Métrique</th>
                ${aoiIds.map((id: string) => `<th style="padding: 12px; text-align: center; border: 1px solid #ddd;">${id}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              <tr style="background-color: #f8f9fa;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Nombre de fixations</td>
                ${autoAOIs.map((aoi: any) => `<td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${aoi.fixationCount}</td>`).join('')}
              </tr>
              <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Temps total (ms)</td>
                ${aoiIds.map((id: string) => `<td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${(autoAoiTimes[id] as number).toFixed(0)}</td>`).join('')}
              </tr>
              <tr style="background-color: #f8f9fa;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">TTFF (ms)</td>
                ${aoiIds.map((id: string) => `<td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${autoAoiTtff[id] !== null ? (autoAoiTtff[id] as number).toFixed(0) : 'Jamais'}</td>`).join('')}
              </tr>
              <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Temps moyen par fixation (ms)</td>
                ${autoAOIs.map((aoi: any) => {
                  const avgTime = aoi.fixationCount > 0 ? ((autoAoiTimes[aoi.id] as number) / aoi.fixationCount).toFixed(0) : '0';
                  return `<td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${avgTime}</td>`;
                }).join('')}
              </tr>
            </tbody>
          </table>
          <div style="margin-top: 10px; padding: 10px; background: #f8f9fa; border-radius: 5px;">
            <strong>Totaux:</strong> ${totalAutoAOIFixations} fixations | ${totalAutoAOITime.toFixed(0)} ms total | ${avgAutoAOITime.toFixed(0)} ms/fixation en moyenne
          </div>
        </div>
      </div>
    `;
  }

  // Remplir le conteneur des métriques AOI
  aoiMetricsContainer.innerHTML = `${predefinedAoiMetricsHTML}${autoAoiMetricsHTML}`;

  // Créer le tableau des fixations
  let fixationsTableHTML = '<div style="grid-column: 1 / -1;"><h3 style="margin-top: 30px; margin-bottom: 10px;">Détails des fixations</h3>';
  fixationsTableHTML += '<div style="max-height: 400px; overflow-y: auto; border: 1px solid #ddd; border-radius: 5px;">';
  fixationsTableHTML += '<table style="width: 100%; border-collapse: collapse; font-size: 12px;">';
  fixationsTableHTML += '<thead style="position: sticky; top: 0; background-color: #f8f9fa; border-bottom: 2px solid #dee2e6;">';
  fixationsTableHTML += '<tr><th style="padding: 8px; text-align: left;">#</th><th style="padding: 8px; text-align: right;">X</th><th style="padding: 8px; text-align: right;">Y</th><th style="padding: 8px; text-align: right;">Durée (ms)</th><th style="padding: 8px; text-align: right;">Latence depuis début (ms)</th><th style="padding: 8px; text-align: right;">% Temps</th></tr>';
  fixationsTableHTML += '</thead><tbody>';

  fixations.forEach((fix: any, idx: number) => {
    const duration = fix.endTime - fix.startTime;
    const latency = fix.startTime;
    const percentage = ((duration / totalFixationTime) * 100).toFixed(2);
    fixationsTableHTML += `<tr style="border-bottom: 1px solid #eee;">
      <td style="padding: 6px;">${idx + 1}</td>
      <td style="padding: 6px; text-align: right;">${fix.x.toFixed(0)}</td>
      <td style="padding: 6px; text-align: right;">${fix.y.toFixed(0)}</td>
      <td style="padding: 6px; text-align: right;">${duration.toFixed(0)}</td>
      <td style="padding: 6px; text-align: right;">${latency.toFixed(0)}</td>
      <td style="padding: 6px; text-align: right;">${percentage}%</td>
    </tr>`;
  });
  fixationsTableHTML += '</tbody></table></div></div>';

  // Remplir le conteneur des métriques générales
  generalMetricsContainer.innerHTML = `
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
    ${fixationsTableHTML}
  `;

  // Créer les histogrammes
  createFixationHistograms(fixations, totalFixationTime);
  if (hasPredefinedAOI) {
    createPredefinedAOIHistograms(aoiTimes, fixCount);
  }
  if (hasAutoAOI) {
    createAutoAOIHistograms(autoAOIs, autoAoiTimes);
  }

}

function createFixationHistograms(fixations: any[], totalFixationTime: number) {
  const container = document.getElementById('fixation-histograms');
  if (!container) return;

  // Calcul des latences depuis le début de l'enregistrement (déjà en ms)
  const latencies = fixations.map((f: any) => f.startTime);
  const proportions = fixations.map((f: any) => ((f.endTime - f.startTime) / totalFixationTime) * 100);

  let html = '<h3 style="margin-top: 30px; margin-bottom: 15px;">Graphiques des fixations</h3>';
  html += '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px;">';
  
  // Graphique latences
  html += '<div style="background: white; padding: 15px; border: 1px solid #ddd; border-radius: 5px;">';
  html += '<h4 style="margin-top: 0; font-size: 14px;">Latence depuis le début (ms)</h4>';
  html += '<canvas id="latency-line-chart" width="400" height="200"></canvas>';
  html += '</div>';
  
  // Histogramme proportions
  html += '<div style="background: white; padding: 15px; border: 1px solid #ddd; border-radius: 5px;">';
  html += '<h4 style="margin-top: 0; font-size: 14px;">Proportion du temps total par fixation</h4>';
  html += '<canvas id="proportion-bar-chart" width="400" height="200"></canvas>';
  html += '</div>';
  
  html += '</div>';
  container.innerHTML = html;

  // Dessiner les graphiques
  setTimeout(() => {
    drawLineChart('latency-line-chart', latencies, 'Latence (ms)', '#28a745');
    drawProportionBarChart('proportion-bar-chart', proportions, '% du temps total', '#dc3545');
  }, 0);
}

function createPredefinedAOIHistograms(aoiTimes: any, fixCount: any) {
  const container = document.getElementById('aoi-histograms');
  if (!container) return;

  // Calculer les proportions de fixations par AOI
  const totalFixations = Object.values(fixCount).reduce((sum: number, count) => sum + (count as number), 0);
  const aoiProportions: any = {};
  for (const [aoiId, count] of Object.entries(fixCount)) {
    aoiProportions[aoiId] = totalFixations > 0 ? ((count as number) / totalFixations) * 100 : 0;
  }

  // Ajouter l'histogramme AOI prédéterminées
  let aoiHTML = '<div style="background: white; padding: 15px; border: 1px solid #ddd; border-radius: 5px; border-left: 4px solid #28a745;">';
  aoiHTML += '<h4 style="margin-top: 0; font-size: 14px;">Proportion de fixations par AOI prédéterminée</h4>';
  aoiHTML += '<canvas id="predefined-aoi-proportion-histogram" width="400" height="200"></canvas>';
  aoiHTML += '</div>';

  container.innerHTML += aoiHTML;

  setTimeout(() => {
    drawBarChart('predefined-aoi-proportion-histogram', aoiProportions, '% des fixations', '#28a745');
  }, 0);
}

function createAutoAOIHistograms(autoAOIs: any[], autoAoiTimes: any) {
  const container = document.getElementById('aoi-histograms');
  if (!container) return;

  // Calculer les proportions de fixations par AOI automatique
  const totalFixations = autoAOIs.reduce((sum, aoi) => sum + aoi.fixationCount, 0);
  const aoiProportions: any = {};
  for (const aoi of autoAOIs) {
    aoiProportions[aoi.id] = totalFixations > 0 ? (aoi.fixationCount / totalFixations) * 100 : 0;
  }

  // Ajouter l'histogramme AOI automatiques
  let aoiHTML = '<div style="background: white; padding: 15px; border: 1px solid #ddd; border-radius: 5px; border-left: 4px solid #007bff;">';
  aoiHTML += '<h4 style="margin-top: 0; font-size: 14px;">Proportion de fixations par AOI automatique</h4>';
  aoiHTML += '<canvas id="auto-aoi-proportion-histogram" width="400" height="200"></canvas>';
  aoiHTML += '</div>';

  container.innerHTML += aoiHTML;

  setTimeout(() => {
    drawBarChart('auto-aoi-proportion-histogram', aoiProportions, '% des fixations', '#007bff');
  }, 0);
}

function drawLineChart(canvasId: string, data: number[], yLabel: string, color: string) {
  const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
  if (!canvas) return;
  
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  
  const width = canvas.width;
  const height = canvas.height;
  const padding = 50;
  const chartWidth = width - 2 * padding;
  const chartHeight = height - 2 * padding;
  
  ctx.clearRect(0, 0, width, height);
  
  if (data.length === 0) return;
  
  const maxValue = Math.max(...data, 1);
  const minValue = Math.min(...data, 0);
  const range = maxValue - minValue || 1;
  
  // Dessiner les axes
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, padding);
  ctx.lineTo(padding, height - padding);
  ctx.lineTo(width - padding, height - padding);
  ctx.stroke();
  
  // Graduations axe Y
  ctx.fillStyle = '#333';
  ctx.font = '10px Arial';
  ctx.textAlign = 'right';
  const numYTicks = 5;
  for (let i = 0; i <= numYTicks; i++) {
    const value = minValue + (range * i / numYTicks);
    const y = height - padding - (i / numYTicks) * chartHeight;
    
    // Ligne de grille
    ctx.strokeStyle = '#ddd';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
    
    // Valeur
    ctx.fillStyle = '#333';
    ctx.fillText(value.toFixed(0), padding - 5, y + 3);
  }
  
  // Redessiner l'axe Y par-dessus les lignes de grille
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, padding);
  ctx.lineTo(padding, height - padding);
  ctx.stroke();
  
  // Dessiner la ligne
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  
  data.forEach((value, i) => {
    const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
    const y = height - padding - ((value - minValue) / range) * chartHeight;
    
    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  });
  ctx.stroke();
  
  // Dessiner les points
  ctx.fillStyle = color;
  data.forEach((value, i) => {
    const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
    const y = height - padding - ((value - minValue) / range) * chartHeight;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  });
  
  // Étiquettes
  ctx.fillStyle = '#333';
  ctx.font = '10px Arial';
  ctx.textAlign = 'center';
  
  // Axe X - afficher quelques indices
  const step = Math.max(1, Math.floor(data.length / 10));
  for (let i = 0; i < data.length; i += step) {
    const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
    ctx.fillText((i + 1).toString(), x, height - padding + 15);
  }
  
  // Étiquette axe X
  ctx.font = '12px Arial';
  ctx.fillText('Numéro de fixation', width / 2, height - 10);
  
  // Étiquette axe Y
  ctx.save();
  ctx.translate(10, height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}

function drawBarChart(canvasId: string, data: any, yLabel: string, color: string) {
  const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
  if (!canvas) return;
  
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  
  const entries = Object.entries(data);
  if (entries.length === 0) return;
  
  const width = canvas.width;
  const height = canvas.height;
  const padding = 40;
  const chartWidth = width - 2 * padding;
  const chartHeight = height - 2 * padding;
  
  ctx.clearRect(0, 0, width, height);
  
  const maxValue = Math.max(...entries.map(([, v]) => v as number), 1);
  const barWidth = chartWidth / entries.length;
  
  // Axes
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, padding);
  ctx.lineTo(padding, height - padding);
  ctx.lineTo(width - padding, height - padding);
  ctx.stroke();
  
  // Graduations axe Y
  ctx.fillStyle = '#333';
  ctx.font = '10px Arial';
  ctx.textAlign = 'right';
  const numYTicks = 5;
  for (let i = 0; i <= numYTicks; i++) {
    const value = (maxValue * i / numYTicks);
    const y = height - padding - (i / numYTicks) * chartHeight;
    
    // Ligne de grille
    ctx.strokeStyle = '#ddd';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
    
    // Valeur
    ctx.fillStyle = '#333';
    ctx.fillText(value.toFixed(0), padding - 5, y + 3);
  }
  
  // Redessiner l'axe Y
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, padding);
  ctx.lineTo(padding, height - padding);
  ctx.stroke();
  
  // Dessiner les barres
  entries.forEach(([label, value], i) => {
    const barHeight = ((value as number) / maxValue) * chartHeight;
    const x = padding + i * barWidth;
    const y = height - padding - barHeight;
    
    ctx.fillStyle = color;
    ctx.fillRect(x + 5, y, barWidth - 10, barHeight);
    
    // Valeur au-dessus
    ctx.fillStyle = '#333';
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText((value as number).toFixed(0), x + barWidth / 2, y - 5);
    
    // Label
    ctx.fillText(label, x + barWidth / 2, height - padding + 15);
  });
  
  // Redessiner l'axe X
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, padding);
  ctx.lineTo(padding, height - padding);
  ctx.lineTo(width - padding, height - padding);
  ctx.stroke();
  
  // Étiquette axe Y
  ctx.fillStyle = '#333';
  ctx.font = '12px Arial';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(10, height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}

function drawProportionBarChart(canvasId: string, data: number[], yLabel: string, color: string) {
  const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
  if (!canvas) return;
  
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  
  const width = canvas.width;
  const height = canvas.height;
  const padding = 50;
  const chartWidth = width - 2 * padding;
  const chartHeight = height - 2 * padding;
  
  ctx.clearRect(0, 0, width, height);
  
  if (data.length === 0) return;
  
  const maxValue = Math.max(...data, 1);
  const barWidth = chartWidth / data.length;
  
  // Axes
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, padding);
  ctx.lineTo(padding, height - padding);
  ctx.lineTo(width - padding, height - padding);
  ctx.stroke();
  
  // Graduations axe Y
  ctx.fillStyle = '#333';
  ctx.font = '10px Arial';
  ctx.textAlign = 'right';
  const numYTicks = 5;
  for (let i = 0; i <= numYTicks; i++) {
    const value = (maxValue * i / numYTicks);
    const y = height - padding - (i / numYTicks) * chartHeight;
    
    // Ligne de grille
    ctx.strokeStyle = '#ddd';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
    
    // Valeur
    ctx.fillStyle = '#333';
    ctx.fillText(value.toFixed(1), padding - 5, y + 3);
  }
  
  // Redessiner l'axe Y
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, padding);
  ctx.lineTo(padding, height - padding);
  ctx.stroke();
  
  // Dessiner les barres
  data.forEach((value, i) => {
    const barHeight = (value / maxValue) * chartHeight;
    const x = padding + i * barWidth;
    const y = height - padding - barHeight;
    
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y, barWidth - 2, barHeight);
  });
  
  // Redessiner l'axe X
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, height - padding);
  ctx.lineTo(width - padding, height - padding);
  ctx.stroke();
  
  // Étiquettes
  ctx.fillStyle = '#333';
  ctx.font = '10px Arial';
  ctx.textAlign = 'center';
  
  // Axe X - afficher quelques indices
  const step = Math.max(1, Math.floor(data.length / 10));
  for (let i = 0; i < data.length; i += step) {
    const x = padding + (i + 0.5) * barWidth;
    ctx.fillText((i + 1).toString(), x, height - padding + 15);
  }
  
  // Étiquette axe X
  ctx.font = '12px Arial';
  ctx.fillText('Numéro de fixation', width / 2, height - 10);
  
  // Étiquette axe Y
  ctx.save();
  ctx.translate(10, height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}

function handleExport(): void {
  if (!lastComputedMetrics) return;
  const params = ParametersManager.getInstance().getAll();
  const exportData = buildExportData(lastComputedMetrics, currentImageId, currentAlgorithm, params);
  downloadJson(exportData, generateFilename(currentImageId));
}

async function main() {
  const imageSelect = document.getElementById("image-select") as HTMLSelectElement;
  const algorithmSelect = document.getElementById("algorithm-select") as HTMLSelectElement;

  // Initialiser le panneau de contrôle avec le callback d'export
  const controlPanel = new ControlPanel('control-panel-container', { onExport: handleExport });
  controlPanelInstance = controlPanel;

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
    const algorithm = algorithmSelect.value as 'IDT' | 'IVT' | 'HMM';
    currentAlgorithm = algorithm;
    controlPanel.updateForAlgorithm(algorithm);

    const imageId = imageSelect.value;
    await processImage(imageId);
  });

  // Initialisation
  const initialAlgorithm = algorithmSelect.value as 'IDT' | 'IVT' | 'HMM';
  controlPanel.updateForAlgorithm(initialAlgorithm);

  const initialImage = imageSelect.value;
  await processImage(initialImage);
}

main();