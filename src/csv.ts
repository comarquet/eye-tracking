import type { GazePoint } from "./types.js"; 

export async function loadCSVFromServer(url: string): Promise<GazePoint[]> {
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