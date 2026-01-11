import type { GazePoint, Fixation } from "./types.js";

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

export async function loadAuthorFixations(url: string): Promise<Fixation[]> {
    const text = await fetch(url).then(r => {
        if (!r.ok) throw new Error("Impossible de charger le CSV des fixations auteurs");
        return r.text();
    });

    const lines = text.trim().split(/\r?\n/);
    const header = lines[0].split(",");

    const colFixId = header.indexOf("fixation_id");
    const colStartTime = header.indexOf("start_time");
    const colEndTime = header.indexOf("end_time");
    const colX = header.indexOf("x_mean");
    const colY = header.indexOf("y_mean");

    if (colFixId === -1 || colStartTime === -1 || colEndTime === -1 || colX === -1 || colY === -1) {
        throw new Error("Colonnes nécessaires absentes dans le CSV des fixations auteurs");
    }

    const fixations: Fixation[] = [];

    for (let i = 1; i < lines.length; i++) {
        const row = lines[i].split(",");
        const fixId = parseInt(row[colFixId]);
        const startTime = parseFloat(row[colStartTime]) * 1000;
        const endTime = parseFloat(row[colEndTime]) * 1000;
        const x = parseFloat(row[colX]);
        const y = parseFloat(row[colY]);

        if (!isNaN(fixId) && !isNaN(startTime) && !isNaN(endTime) && !isNaN(x) && !isNaN(y)) {
            fixations.push({ x, y, startTime, endTime, index: fixId });
        }
    }

    return fixations;
}