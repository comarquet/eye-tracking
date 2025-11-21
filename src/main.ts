console.log("main.ts exécuté"); 

type GazePoint = {
  x: number;
  y: number;
  t: number; 
  weight?: number;
};

type Fixation = {
  x: number;
  y: number;
  startTime: number;
  endTime: number;
  index: number; 
};

type Point = {
  x: number;
  y: number;
};

type PolygonAOI = {
  id: string;
  vertices: Point[];
};

const POLYGON_AOIS: PolygonAOI[] = [
  {
    id: "AOI-parasol",
    vertices: [
      { x: 89, y: 446 },
      { x: 108, y: 449 },
      { x: 110, y: 429 },
      { x: 140, y: 408 },
      { x: 112, y: 401 },
      { x: 113, y: 330 },
      { x: 332, y: 312 },
      { x: 110, y: 188 },
      { x: 2, y: 220 },
      { x: 2, y: 309 },
      { x: 91, y: 315 },
      { x: 87, y: 406 },
      { x: 58, y: 411 },
      { x: 89, y: 427 },
      { x: 89, y: 446 }
    ]
  },
  {
    id: "AOI-island",
    vertices: [
      { x: 333, y: 332 },
      { x: 632, y: 334 },
      { x: 616, y: 319 },
      { x: 584, y: 332 },
      { x: 580, y: 299 },
      { x: 326, y: 297 }
    ]
  }
];


// Chargement CSV (x, y, temps)

async function loadCSVFromServer(url: string): Promise<GazePoint[]> {
  const text = await fetch(url).then(r => {
    if (!r.ok) throw new Error("Impossible de charger le CSV");
    return r.text();
  });

  const lines = text.trim().split(/\r?\n/);
  const header = lines[0].split(";");

  const colX = header.indexOf("predX_px");
  const colY = header.indexOf("predY_px");
  const colT = header.indexOf("t_ms");

  if (colX === -1 || colY === -1 || colT === -1) {
    throw new Error("Colonnes predX_px, predY_px ou timestamp_ms absentes dans le CSV");
  }

  const points: GazePoint[] = [];

  for (let i = 1; i < lines.length; i++) {
    const row = lines[i].split(";");
    const x = parseFloat(row[colX]);
    const y = parseFloat(row[colY]);
    const t = parseFloat(row[colT]);

    if (!isNaN(x) && !isNaN(y) && !isNaN(t)) {
      points.push({ x, y, t });
    }
  }

  return points;
}

function waitForImage(imgId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = document.getElementById(imgId) as HTMLImageElement | null;
    if (!img) {
      reject(new Error(`Image avec id="${imgId}" introuvable`));
      return;
    }

    if (img.complete) {
      resolve();
      return;
    }

    img.addEventListener("load", () => resolve(), { once: true });
    img.addEventListener("error", () => reject(new Error("Erreur de chargement de l'image")), {
      once: true,
    });
  });
}

function setupCanvas(imgId: string, canvasId: string): HTMLCanvasElement {
  const img = document.getElementById(imgId) as HTMLImageElement | null;
  const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;

  if (!img || !canvas) {
    throw new Error(`Impossible de trouver ${imgId} ou ${canvasId} dans le DOM`);
  }

  canvas.width = img.width;
  canvas.height = img.height;
  return canvas;
}

// Calcule une carte de densité (grille width x height) à partir des points

function computeDensityMap(
  points: GazePoint[],
  width: number,
  height: number,
  radius: number,
  sigma?: number
): Float32Array {
  const density = new Float32Array(width * height);
  const s = sigma ?? radius / 2;
  const twoSigma2 = 2 * s * s;


  for (const p of points) {
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    const w = p.weight ?? 1;

    const xMin = Math.max(0, cx - radius);
    const xMax = Math.min(width - 1, cx + radius);
    const yMin = Math.max(0, cy - radius);
    const yMax = Math.min(height - 1, cy + radius);

    for (let y = yMin; y <= yMax; y++) {
      const dy = y - cy;
      for (let x = xMin; x <= xMax; x++) {
        const dx = x - cx;
        const dist2 = dx * dx + dy * dy;

        if (dist2 > radius * radius) continue;

        const k = Math.exp(-dist2 / twoSigma2); // noyau gaussien
        const idx = y * width + x;
        density[idx] += w * k;
      }
    }
  }

  return density;
}

function colormapJet(t: number): { r: number; g: number; b: number } {
  t = Math.max(0, Math.min(1, t));
  let r = 0, g = 0, b = 0;

  if (t < 0.25) {
    const tt = t / 0.25;
    g = Math.round(255 * tt);
    b = 255;
  } else if (t < 0.5) {
    const tt = (t - 0.25) / 0.25;
    g = 255;
    b = Math.round(255 * (1 - tt));
  } else if (t < 0.75) {
    const tt = (t - 0.5) / 0.25;
    r = Math.round(255 * tt);
    g = 255;
  } else {
    const tt = (t - 0.75) / 0.25;
    r = 255;
    g = Math.round(255 * (1 - tt));
  }

  return { r, g, b };
}

// Transforme une carte de densité en ImageData colorisée (Jet)

function createHeatmapImageData(
  density: Float32Array,
  width: number,
  height: number
): ImageData {
  const imageData = new ImageData(width, height);
  const data = imageData.data;

  // Chercher la densité max pour normaliser
  let maxVal = 0;
  for (let i = 0; i < density.length; i++) {
    if (density[i] > maxVal) maxVal = density[i];
  }
  if (maxVal === 0) return imageData;

  for (let i = 0; i < density.length; i++) {
    const v = density[i];

    const offset = i * 4;

    if (v <= 0) {
      data[offset + 3] = 0;
      continue;
    }

    const gamma = 0.3;
    const norm = Math.pow(v / maxVal, gamma);

    const { r, g, b } = colormapJet(norm);

    data[offset] = r;
    data[offset + 1] = g;
    data[offset + 2] = b;

    // transparence en fonction de la densité (tu peux ajuster le facteur)
    // const a = 40 + 175 * norm;
    // data[offset + 3] = Math.round(a);

    data[offset + 3] = Math.round(255 * norm);
  }

  return imageData;
}

function renderHeatmap(points: GazePoint[]): void {
  const canvas = setupCanvas("stimulus-heat", "heatmap");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    console.error("Impossible d'obtenir le contexte 2D du canvas heatmap");
    return;
  }

  const { width, height } = canvas;
  const radius = 30;
  const sigma = 7;

  const density = computeDensityMap(points, width, height, radius, sigma);

  const heatmapData = createHeatmapImageData(density, width, height);

  ctx.putImageData(heatmapData, 0, 0);
}

// Détection de fixations

function computeFixations(
  points: GazePoint[],
  spatialRadiusPx: number,
  minDurationMs: number
): Fixation[] {
  if (points.length === 0) return [];

  const sorted = [...points].sort((a, b) => a.t - b.t);

  const fixations: Fixation[] = [];
  let cluster: GazePoint[] = [];
  let sumX = 0;
  let sumY = 0;
  let index = 1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const startTime = cluster[0].t;
    const endTime = cluster[cluster.length - 1].t;
    const duration = endTime - startTime;

    if (duration >= minDurationMs) {
      const cx = sumX / cluster.length;
      const cy = sumY / cluster.length;
      fixations.push({ x: cx, y: cy, startTime, endTime, index: index++ });
    }

    cluster = [];
    sumX = 0;
    sumY = 0;
  };

  for (const p of sorted) {
    if (cluster.length === 0) {
      cluster.push(p);
      sumX = p.x;
      sumY = p.y;
      continue;
    }

    const centerX = sumX / cluster.length;
    const centerY = sumY / cluster.length;
    const dx = p.x - centerX;
    const dy = p.y - centerY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist <= spatialRadiusPx) {
      cluster.push(p);
      sumX += p.x;
      sumY += p.y;
    } else {
      flushCluster();
      cluster.push(p);
      sumX = p.x;
      sumY = p.y;
    }
  }

  flushCluster();
  return fixations;
}

// Dessin des fixations + trajectoire

function drawFixations(fixations: Fixation[]): void {
  const canvas = setupCanvas("stimulus-fix", "fixations");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    console.error("Impossible d'obtenir le contexte 2D du canvas fixations");
    return;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 2;
  ctx.font = "16px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < fixations.length; i++) {
    const f = fixations[i];

    // Rayon proportionnel à la durée de la fixation
    const duration = f.endTime - f.startTime;
    const baseRadius = 10;
    const radius = baseRadius + duration / 50;

    // Trait depuis la fixation précédente
    if (i > 0) {
      const prev = fixations[i - 1];
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(f.x, f.y);
      ctx.strokeStyle = "rgba(255, 200, 0, 0.9)";
      ctx.stroke();
    }

    // Cercle de fixation
    ctx.beginPath();
    ctx.arc(f.x, f.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 165, 0, 0.7)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 140, 0, 1)";
    ctx.stroke();

    // Numéro de la fixation
    ctx.fillStyle = "#000";
    ctx.fillText(String(f.index), f.x, f.y);
  }
}

// Affichage des AOIs (zones d'intérêt)

function drawPolygonAOIs(aoiList: PolygonAOI[]): void {
  const canvas = setupCanvas("stimulus-aoi", "aoi");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    console.error("Impossible d'obtenir le contexte 2D pour les AOI");
    return;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 2;
  ctx.font = "16px sans-serif";
  ctx.textBaseline = "top";

  for (const aoi of aoiList) {
    const vertices = aoi.vertices;
    if (vertices.length < 3) continue; // pas un polygone

    // Remplissage semi-transparent
    ctx.beginPath();
    ctx.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
      ctx.lineTo(vertices[i].x, vertices[i].y);
    }
    ctx.closePath();

    ctx.fillStyle = "rgba(153, 255, 153, 0.30)";
    ctx.fill();

    ctx.strokeStyle = "rgba(204, 102, 0, 0.9)";
    ctx.stroke();
  }
}

function pointInPolygon(point: Point, vertices: Point[]): boolean {
  let inside = false;

  // Algo du rayon horizontal
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].x, yi = vertices[i].y;
    const xj = vertices[j].x, yj = vertices[j].y;

    const intersect =
      (yi > point.y) !== (yj > point.y) &&
      point.x <
      ((xj - xi) * (point.y - yi)) / (yj - yi + 0.0000001) + xi; // petite epsilon pour éviter /0

    if (intersect) inside = !inside;
  }

  return inside;
}

function computePolygonAOITimes(
  fixations: Fixation[],
  aoiList: PolygonAOI[]
): Record<string, number> {
  const results: Record<string, number> = {};

  for (const aoi of aoiList) {
    results[aoi.id] = 0;
  }

  for (const f of fixations) {
    const p: Point = { x: f.x, y: f.y };
    const duration = f.endTime - f.startTime;

    for (const aoi of aoiList) {
      if (pointInPolygon(p, aoi.vertices)) {
        results[aoi.id] += duration;
      }
    }
  }

  return results;
}

function drawAOIHistogram(aoiTimes: Record<string, number>): void {
  const canvas = document.getElementById("aoi-histogram") as HTMLCanvasElement | null;
  if (!canvas) {
    console.error("Canvas aoi-histogram introuvable");
    return;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    console.error("Impossible d'obtenir le contexte 2D pour l'histogramme");
    return;
  }

  const entries = Object.entries(aoiTimes); // [ [id, time], ... ]
  if (entries.length === 0) {
    return;
  }

  const totalTime = entries.reduce((sum, [, t]) => sum + t, 0);
  if (totalTime <= 0) {
    // Personne n'est entré dans aucune AOI
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = "16px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Aucune fixation dans les AOI", canvas.width / 2, canvas.height / 2);
    return;
  }

  // Normalisation : proportions entre 0 et 1
  const normalized = entries.map(([id, t]) => ({
    id,
    time: t,
    proportion: t / totalTime
  }));

  // Paramètres graphiques
  const marginLeft = 60;
  const marginRight = 20;
  const marginTop = 20;
  const marginBottom = 60;

  const plotWidth = canvas.width - marginLeft - marginRight;
  const plotHeight = canvas.height - marginTop - marginBottom;

  const n = normalized.length;
  const barGap = 10;
  const barWidth = Math.max(10, (plotWidth - barGap * (n - 1)) / n);

  // Nettoyage
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Axe Y (0 → 1)
  ctx.strokeStyle = "black";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(marginLeft, marginTop);
  ctx.lineTo(marginLeft, marginTop + plotHeight);
  ctx.stroke();

  // Axe X
  ctx.beginPath();
  ctx.moveTo(marginLeft, marginTop + plotHeight);
  ctx.lineTo(marginLeft + plotWidth, marginTop + plotHeight);
  ctx.stroke();

  ctx.font = "12px sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  // Marques sur l’axe Y (0, 0.25, 0.5, 0.75, 1)
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  for (const v of yTicks) {
    const y = marginTop + plotHeight * (1 - v);
    ctx.beginPath();
    ctx.moveTo(marginLeft - 5, y);
    ctx.lineTo(marginLeft, y);
    ctx.stroke();
    ctx.fillText((v * 100).toFixed(0) + " %", marginLeft - 8, y);
  }

  // Dessin des barres
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const maxBarHeight = plotHeight; // 1 = plein pot

  normalized.forEach((item, index) => {
    const x =
      marginLeft + index * (barWidth + barGap);
    const barHeight = item.proportion * maxBarHeight;
    const y = marginTop + plotHeight - barHeight;

    // Barre
    ctx.fillStyle = "rgba(0, 120, 255, 0.7)";
    ctx.fillRect(x, y, barWidth, barHeight);

    // Contour
    ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
    ctx.strokeRect(x, y, barWidth, barHeight);

    // Label AOI (id) sous la barre
    const labelY = marginTop + plotHeight + 5;
    ctx.save();
    // Si ton label est long, tu peux le écrire verticalement
    // ici je laisse horizontal pour commencer
    ctx.translate(x + barWidth / 2, labelY);
    ctx.rotate(0);
    ctx.fillStyle = "black";
    ctx.fillText(item.id, 0, 0);
    ctx.restore();

    // Pourcentage au-dessus de la barre
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "black";
    ctx.fillText(
      (item.proportion * 100).toFixed(1) + "%",
      x + barWidth / 2,
      y - 2
    );
    ctx.textBaseline = "top"; // on remet pour les labels suivants
  });

  // Titre (optionnel)
  ctx.font = "14px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(
    "Proportion du temps de fixation par AOI",
    canvas.width / 2,
    2
  );
}


async function main() {
  try {
    await Promise.all([
      waitForImage("stimulus-heat"),
      waitForImage("stimulus-fix"),
      waitForImage("stimulus-aoi"),
    ]);

    const points = await loadCSVFromServer("./data/gaze.csv");
    console.log("CSV chargé automatiquement :", points);

    // Heatmap sur l'image du bas
    renderHeatmap(points);

    // Séquence de fixations sur l'image du haut
    const spatialRadiusPx = 40;   // points à <= 40 px du centre
    const minDurationMs = 80;     // durée mini pour être une fixation
    const fixations = computeFixations(points, spatialRadiusPx, minDurationMs);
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