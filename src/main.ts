console.log("main.ts exécuté"); 

interface GazePoint {
  predX_px: number;
  predY_px: number;
}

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
      points.push({ predX_px: x, predY_px: y });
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
 * Dessine une carte de densité en niveau de gris à partir des points de regard.
 */
function drawDensity(
  ctx: CanvasRenderingContext2D,
  points: GazePoint[],
  radius: number = 60
): void {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);

  ctx.globalAlpha = 0.25;
  ctx.globalCompositeOperation = "lighter";

  for (const p of points) {
    const x = p.predX_px;
    const y = p.predY_px;

    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, "rgba(0,0,0,1)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");

    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  ctx.globalAlpha = 1.0;
  ctx.globalCompositeOperation = "source-over";
}

/**
 * Applique une color map sur la carte de densité.
 */
function colorizeHeatmap(ctx: CanvasRenderingContext2D): void {
  const { width, height } = ctx.canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // 1. trouver la valeur max (on utilise le canal rouge)
  let maxVal = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > maxVal) {
      maxVal = data[i];
    }
  }
  if (maxVal === 0) {
    return;
  }

  // 2. colorisation
  for (let i = 0; i < data.length; i += 4) {
    const value = data[i]; // r == g == b
    const norm = value / maxVal;

    if (norm === 0) {
      // pixel sans densité -> transparent
      data[i + 3] = 0;
      continue;
    }

    const { r, g, b, a } = colormapJet(norm);
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Simple colormap bleu -> cyan -> vert -> jaune -> rouge.
 */
function colormapJet(t: number): { r: number; g: number; b: number; a: number } {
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

  const alpha = Math.round(255 * 0.8);
  return { r, g, b, a: alpha };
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

  drawDensity(ctx, points, 60);
  colorizeHeatmap(ctx);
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
