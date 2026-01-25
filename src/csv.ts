import type { GazePoint } from "./types.js";

export async function loadRawGazeData(url: string): Promise<GazePoint[]> {
    const text = await fetch(url).then(r => {
        if (!r.ok) throw new Error("Impossible de charger le CSV");
        return r.text();
    });

    const lines = text.trim().split(/\r?\n/);
    const header = lines[0].split(",");

    const colX = header.indexOf("x");
    const colY = header.indexOf("y");
    const colT = header.indexOf("time");

    if (colX === -1 || colY === -1 || colT === -1) {
        throw new Error("Colonnes x, y ou time absentes dans le CSV");
    }

    const points: GazePoint[] = [];

    for (let i = 1; i < lines.length; i++) {
        const row = lines[i].split(",");
        const x = parseFloat(row[colX]);
        const y = parseFloat(row[colY]);
        const t = parseFloat(row[colT]) * 1000;

        if (!isNaN(x) && !isNaN(y) && !isNaN(t)) {
            points.push({ x, y, t });
        }
    }

    return points;
}