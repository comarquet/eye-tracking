import type { GazePoint, Fixation, Point, PolygonAOI } from "./types.js";
import { setupCanvas } from "./canvasUtils.js";

// ============================================================================
// TYPES POUR LES FIXATIONS
// ============================================================================

export type FixationStatistics = {
    count: number;
    totalDuration: number;
    meanDuration: number;
    medianDuration: number;
    stdDevDuration: number;
    minDuration: number;
    maxDuration: number;
};

export type FirstFixationMetrics = {
    fixation: Fixation | null;
    aoiId: string | null;
    latency: number;
};

export function computeFixationsIDT(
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
        const duration = endTime - startTime; // Déjà en ms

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

export function drawFixations(fixations: Fixation[]): void {
    const canvas = setupCanvas("stimulus-fix", "fixations");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        console.error("Impossible d'obtenir le contexte 2D du canvas fixations");
        return;
    }

    const img = document.getElementById("stimulus-fix") as HTMLImageElement;
    // Calculer le scale basé sur les dimensions naturelles de l'image
    const scaleX = canvas.width / img.naturalWidth;
    const scaleY = canvas.height / img.naturalHeight;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2;
    ctx.font = "16px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < fixations.length; i++) {
        const f = fixations[i];

        const duration = f.endTime - f.startTime;
        const baseRadius = 10;
        const radius = baseRadius + duration / 50;

        const scaledX = f.x * scaleX;
        const scaledY = f.y * scaleY;

        if (i > 0) {
            const prev = fixations[i - 1];
            const prevScaledX = prev.x * scaleX;
            const prevScaledY = prev.y * scaleY;
            ctx.beginPath();
            ctx.moveTo(prevScaledX, prevScaledY);
            ctx.lineTo(scaledX, scaledY);
            ctx.strokeStyle = "rgba(255, 200, 0, 0.9)";
            ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(scaledX, scaledY, radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 165, 0, 0.7)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 140, 0, 1)";
        ctx.stroke();

        ctx.fillStyle = "#000";
        ctx.fillText(String(f.index), scaledX, scaledY);
    }
}

/**
 * Détecte les fixations avec l'algorithme I-VT (Velocity-Threshold)
 * Alternative à l'algorithme I-DT
 *
 * @param points Points de regard triés par temps
 * @param velocityThreshold Seuil de vélocité en px/ms (ex: 0.03 pour 30 px/s)
 * @param minDurationMs Durée minimale d'une fixation en ms
 */
export function computeFixationsIVT(
    points: GazePoint[],
    velocityThreshold: number = 0.03,
    minDurationMs: number = 80
): Fixation[] {
    if (points.length < 2) return [];

    const sorted = [...points].sort((a, b) => a.t - b.t);
    const fixations: Fixation[] = [];
    let cluster: GazePoint[] = [];
    let index = 1;

    const flushCluster = () => {
        if (cluster.length === 0) return;
        const startTime = cluster[0].t;
        const endTime = cluster[cluster.length - 1].t;
        const duration = endTime - startTime; // Déjà en ms

        if (duration >= minDurationMs) {
            const cx = cluster.reduce((sum, p) => sum + p.x, 0) / cluster.length;
            const cy = cluster.reduce((sum, p) => sum + p.y, 0) / cluster.length;
            fixations.push({ x: cx, y: cy, startTime, endTime, index: index++ });
        }

        cluster = [];
    };

    for (let i = 0; i < sorted.length; i++) {
        const p = sorted[i];

        if (i === 0) {
            cluster.push(p);
            continue;
        }

        const prev = sorted[i - 1];
        const dx = p.x - prev.x;
        const dy = p.y - prev.y;
        const dt = p.t - prev.t;

        if (dt === 0) {
            cluster.push(p);
            continue;
        }

        const velocity = Math.sqrt(dx * dx + dy * dy) / dt;

        if (velocity <= velocityThreshold) {
            cluster.push(p);
        } else {
            flushCluster();
            cluster.push(p);
        }
    }

    flushCluster();
    return fixations;
}

// ============================================================================
// STATISTIQUES SUR LES FIXATIONS
// ============================================================================

/**
 * Calcule les statistiques descriptives sur les fixations
 */
export function computeFixationStatistics(fixations: Fixation[]): FixationStatistics {
    if (fixations.length === 0) {
        return {
            count: 0,
            totalDuration: 0,
            meanDuration: 0,
            medianDuration: 0,
            stdDevDuration: 0,
            minDuration: 0,
            maxDuration: 0
        };
    }

    const durations = fixations.map(f => (f.endTime - f.startTime)); // Déjà en ms
    const totalDuration = durations.reduce((sum, d) => sum + d, 0);
    const meanDuration = totalDuration / durations.length;

    // Médiane
    const sortedDurations = [...durations].sort((a, b) => a - b);
    const mid = Math.floor(sortedDurations.length / 2);
    const medianDuration = sortedDurations.length % 2 === 0
        ? (sortedDurations[mid - 1] + sortedDurations[mid]) / 2
        : sortedDurations[mid];

    // Écart-type
    const variance = durations.reduce((sum, d) => sum + Math.pow(d - meanDuration, 2), 0) / durations.length;
    const stdDevDuration = Math.sqrt(variance);

    return {
        count: fixations.length,
        totalDuration,
        meanDuration,
        medianDuration,
        stdDevDuration,
        minDuration: Math.min(...durations),
        maxDuration: Math.max(...durations)
    };
}

/**
 * Trouve la première fixation et calcule sa latence
 */
export function computeFirstFixation(
    fixations: Fixation[],
    aoiList: PolygonAOI[]
): FirstFixationMetrics {
    if (fixations.length === 0) {
        return {
            fixation: null,
            aoiId: null,
            latency: 0
        };
    }

    const first = fixations[0];
    const latency = first.startTime;

    // Trouver l'AOI de la première fixation
    let aoiId: string | null = null;
    for (const aoi of aoiList) {
        if (pointInPolygon({ x: first.x, y: first.y }, aoi.vertices)) {
            aoiId = aoi.id;
            break;
        }
    }

    return {
        fixation: first,
        aoiId,
        latency
    };
}

/**
 * Calcule la densité de fixations dans une grille
 * Utile pour créer des heatmaps ou analyser la distribution spatiale
 */
export function computeFixationDensityGrid(
    fixations: Fixation[],
    width: number,
    height: number,
    cellSize: number = 50
): number[][] {
    const cols = Math.ceil(width / cellSize);
    const rows = Math.ceil(height / cellSize);
    const grid: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));

    for (const f of fixations) {
        const col = Math.floor(f.x / cellSize);
        const row = Math.floor(f.y / cellSize);
        if (row >= 0 && row < rows && col >= 0 && col < cols) {
            grid[row][col] += f.endTime - f.startTime; // Pondéré par durée
        }
    }

    return grid;
}

/**
 * Calcule le temps avant la première fixation dans chaque AOI
 */
export function computeTimeToFirstFixationPerAOI(
    fixations: Fixation[],
    aoiList: PolygonAOI[]
): Record<string, number | null> {
    const results: Record<string, number | null> = {};

    for (const aoi of aoiList) {
        results[aoi.id] = null; // null = jamais fixé
    }

    for (const f of fixations) {
        const p: Point = { x: f.x, y: f.y };
        for (const aoi of aoiList) {
            if (results[aoi.id] === null && pointInPolygon(p, aoi.vertices)) {
                results[aoi.id] = f.startTime;
            }
        }
    }

    return results;
}

/**
 * Compte le nombre de fixations par AOI
 */
export function computeFixationCountPerAOI(
    fixations: Fixation[],
    aoiList: PolygonAOI[]
): Record<string, number> {
    const results: Record<string, number> = {};

    for (const aoi of aoiList) {
        results[aoi.id] = 0;
    }

    for (const f of fixations) {
        const p: Point = { x: f.x, y: f.y };
        for (const aoi of aoiList) {
            if (pointInPolygon(p, aoi.vertices)) {
                results[aoi.id]++;
            }
        }
    }

    return results;
}

// ============================================================================
// FONCTIONS UTILITAIRES
// ============================================================================

/**
 * Test point-in-polygon (ray casting algorithm)
 */
function pointInPolygon(point: Point, vertices: Point[]): boolean {
    let inside = false;

    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
        const xi = vertices[i].x, yi = vertices[i].y;
        const xj = vertices[j].x, yj = vertices[j].y;

        const intersect =
            (yi > point.y) !== (yj > point.y) &&
            point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 0.0000001) + xi;

        if (intersect) inside = !inside;
    }

    return inside;
}