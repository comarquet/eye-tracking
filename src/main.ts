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
import { detectAutoAOIs, drawAutoAOIs } from "./clustering.js";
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
    } else if (algorithm === "HMM") {
      fixations = computeFixationsHMM(points, params.hmmVelocityMin, params.hmmVelocityMax, params.minDurationMs, params.hmmIterations, params.hmmRestarts);
    } else {
      fixations = computeFixationsIDT(points, params.spatialRadiusPx, params.minDurationMs);
    }

    drawFixations(fixations);
    drawConvexHullForPoints(points, fixations);
    drawConvexHullForFixations(fixations);

    const POLYGON_AOIS = POLYGON_AOIS_MAP[imageId] || [];

    drawPolygonAOIs(POLYGON_AOIS);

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
      totalFixationTime,
      fixations,
      autoAOIs
    });
  } catch (err) {
    console.error("Erreur lors du traitement de l'image:", err);
  }
}

function displayMetrics(data: any) {
  const metricsContainer = document.getElementById("metrics-display");
  if (!metricsContainer) return;

  const { saccades, fixStats, scanpathMetrics, spatialDist, firstFix, ttff, fixCount, aoiTimes, totalFixationTime, fixations, autoAOIs } = data;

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

  // Calcul des métriques AOI
  const totalAOIFixations = Object.values(fixCount).reduce((sum: number, count) => sum + (count as number), 0);
  const totalAOITime = Object.values(aoiTimes).reduce((sum: number, time) => sum + (time as number), 0);
  const avgAOITime = totalAOIFixations > 0 ? totalAOITime / totalAOIFixations : 0;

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
    <div class="metric-card">
      <h3>Nombre total fixations AOI</h3>
      <div class="value">${totalAOIFixations}</div>
    </div>
    <div class="metric-card">
      <h3>Temps total fixations AOI</h3>
      <div class="value">${totalAOITime.toFixed(0)} ms</div>
    </div>
    <div class="metric-card">
      <h3>Temps moyen par fixation AOI</h3>
      <div class="value">${avgAOITime.toFixed(0)} ms</div>
    </div>
    ${aoiTimesHTML}
    ${ttffHTML}
    ${fixCountHTML}
    ${autoAOIs && autoAOIs.length > 0 ? `
      <div style="grid-column: 1 / -1;">
        <h3 style="margin-top: 30px; margin-bottom: 15px; border-top: 2px dashed #007bff; padding-top: 20px;">
          AOI Automatiques (${autoAOIs.length} détectées)
        </h3>
      </div>
      ${autoAOIs.map((aoi: any) => `
        <div class="metric-card" style="border-left: 4px solid rgba(255, 99, 132, 0.9);">
          <h3>${aoi.id}</h3>
          <div class="value">${aoi.fixationCount} fix</div>
          <div style="font-size: 12px; color: #666; margin-top: 5px;">
            ${(aoi.totalDuration / 1000).toFixed(2)}s total
          </div>
        </div>
      `).join('')}
    ` : ''}
    ${fixationsTableHTML}
  `;
  
  // Créer les histogrammes
  createFixationHistograms(fixations, totalFixationTime);
  createAOIHistograms(aoiTimes, fixCount);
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

function createAOIHistograms(aoiTimes: any, fixCount: any) {
  const container = document.getElementById('fixation-histograms');
  if (!container) return;

  // Calculer les proportions de fixations par AOI
  const totalFixations = Object.values(fixCount).reduce((sum: number, count) => sum + (count as number), 0);
  const aoiProportions: any = {};
  for (const [aoiId, count] of Object.entries(fixCount)) {
    aoiProportions[aoiId] = totalFixations > 0 ? ((count as number) / totalFixations) * 100 : 0;
  }

  const existingHTML = container.innerHTML;
  const gridEnd = existingHTML.lastIndexOf('</div>');
  
  // Ajouter l'histogramme AOI avant la fermeture de la grille
  let aoiHTML = '<div style="background: white; padding: 15px; border: 1px solid #ddd; border-radius: 5px;">';
  aoiHTML += '<h4 style="margin-top: 0; font-size: 14px;">Proportion de fixations par AOI</h4>';
  aoiHTML += '<canvas id="aoi-proportion-histogram" width="400" height="200"></canvas>';
  aoiHTML += '</div>';
  
  container.innerHTML = existingHTML.slice(0, gridEnd) + aoiHTML + existingHTML.slice(gridEnd);

  setTimeout(() => {
    drawBarChart('aoi-proportion-histogram', aoiProportions, '% des fixations', '#ffc107');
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
    const algorithm = algorithmSelect.value as 'IDT' | 'IVT' | 'HMM';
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