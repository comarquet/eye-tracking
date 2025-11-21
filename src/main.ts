console.log("main.ts exécuté"); 

type GazePoint = {
  x: number;
  y: number;
  weight?: number;
};

async function loadCSVFromServer(url: string): Promise<GazePoint[]> {
  const text = await fetch(url).then(r => {
    if (!r.ok) throw new Error("Impossible de charger le CSV");
    return r.text();
  });

  const lines = text.trim().split(/\r?\n/);
  const header = lines[0].split(",");

  const colX = header.indexOf("predX_px");
  const colY = header.indexOf("predY_px");

  if (colX === -1 || colY === -1) {
    throw new Error("Colonnes predX_px ou predY_px absentes dans le CSV");
  }

  const points: GazePoint[] = [];

  for (let i = 1; i < lines.length; i++) {
    const row = lines[i].split(",");
    const x = parseFloat(row[colX]);
    const y = parseFloat(row[colY]);

    if (!isNaN(x) && !isNaN(y)) {
      points.push({ x, y });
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


function setupCanvas(): HTMLCanvasElement {
  const img = document.getElementById("stimulus") as HTMLImageElement | null;
  const canvas = document.getElementById("heatmap") as HTMLCanvasElement | null;

  if (!img || !canvas) {
    throw new Error("Impossible de trouver l'image ou le canvas dans le DOM");
  }

  canvas.width = img.width;
  canvas.height = img.height;

  canvas.style.position = "absolute";
  canvas.style.left = "0";
  canvas.style.top = "0";
  canvas.style.pointerEvents = "none";

  return canvas;
}

/**
 * Calcule une carte de densité (grille width x height) à partir des points.
 * On ajoute une gaussienne de rayon "radius" autour de chaque point.
 */
function computeDensityMap(
  points: GazePoint[],
  width: number,
  height: number,
  radius: number,
  sigma?: number
): Float32Array {
  const density = new Float32Array(width * height);
  const s = sigma ?? radius / 2; // largeur de la gaussienne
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

/**
 * Transforme une carte de densité en ImageData colorisée (Jet).
 */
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
  if (maxVal === 0) {
    // Pas de points -> heatmap vide
    return imageData;
  }

  for (let i = 0; i < density.length; i++) {
    const v = density[i];

    const offset = i * 4;

    if (v <= 0) {
      data[offset] = 0;
      data[offset + 1] = 0;
      data[offset + 2] = 0;
      data[offset + 3] = 0;
      continue;
    }

    const gamma = 0.3; // < 1 = augmente les valeurs faibles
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

/**
 * Simple colormap bleu -> cyan -> vert -> jaune -> rouge.
 */
function colormapJet(t: number): { r: number; g: number; b: number } {
  t = Math.max(0, Math.min(1, t));

  let r = 0;
  let g = 0;
  let b = 0;

  if (t < 0.25) { // Bleu -> Cyan
    const tt = t / 0.25;
    r = 0;
    g = Math.round(255 * tt);
    b = 255;
  } else if (t < 0.5) { // Cyan -> Vert
    const tt = (t - 0.25) / 0.25;
    r = 0;
    g = 255;
    b = Math.round(255 * (1 - tt));
  } else if (t < 0.75) { // Vert -> Jaune
    const tt = (t - 0.5) / 0.25;
    r = Math.round(255 * tt);
    g = 255;
    b = 0;
  } else { // Jaune -> Rouge
    const tt = (t - 0.75) / 0.25;
    r = 255;
    g = Math.round(255 * (1 - tt));
    b = 0;
  }

  // const alpha = Math.round(255 * 0.8);
  // return { r, g, b, a: alpha };
  return { r, g, b };
}

/**
 * Fonction qui orchestre le rendu de la heatmap.
 */
function renderHeatmap(points: GazePoint[]): void {
  const canvas = setupCanvas();
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    console.error("Impossible d'obtenir le contexte 2D du canvas");
    return;
  }

  const { width, height } = canvas;

  // 1) (optionnel) dessiner l'image de fond ici si ce n'est pas déjà fait
  // const img = document.getElementById("background") as HTMLImageElement;
  // ctx.drawImage(img, 0, 0, width, height);

  const radius = 30; // rayon en pixels autour de chaque point (à ajuster)
  const sigma = 7;
  const density = computeDensityMap(points, width, height, radius, sigma);

  const heatmapData = createHeatmapImageData(density, width, height);

  ctx.putImageData(heatmapData, 0, 0);
}



async function main() {
  try {
    await waitForImage("stimulus");

    const points = await loadCSVFromServer("./data/gaze.csv");
    console.log("CSV chargé automatiquement :", points);

    renderHeatmap(points);
  } catch (err) {
    console.error(err);
  }
}

main();
