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

async function main() {
  try {
    const points = await loadCSVFromServer("./data/gaze.csv");
    console.log("CSV chargé automatiquement :", points);

    // ici tu appelleras renderHeatmap(points)
  } catch (err) {
    console.error(err);
  }
}

main();
