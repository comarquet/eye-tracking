import type { Fixation, Point, PolygonAOI } from "./types.js";
import { setupCanvas } from "./canvasUtils.js";
import { grahamScan } from "./statistics.js";

export function pointInPolygon(point: Point, vertices: Point[]): boolean {
    let inside = false;

    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
        const xi = vertices[i].x, yi = vertices[i].y;
        const xj = vertices[j].x, yj = vertices[j].y;

        const intersect =
            (yi > point.y) !== (yj > point.y) &&
            point.x <
            ((xj - xi) * (point.y - yi)) / (yj - yi + 0.0000001) + xi;

        if (intersect) inside = !inside;
    }

    return inside;
}

export function computeAOITimes(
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

export const computePolygonAOITimes = computeAOITimes;

export function findFirstFixationInAOI(
    fixations: Fixation[],
    aoiList: PolygonAOI[]
): string | null {
    for (const f of fixations) {
        const p: Point = { x: f.x, y: f.y };
        for (const aoi of aoiList) {
            if (pointInPolygon(p, aoi.vertices)) {
                return aoi.id;
            }
        }
    }
    return null;
}

export function computeTimeToFirstFixationPerAOI(
    fixations: Fixation[],
    aoiList: PolygonAOI[]
): Record<string, number | null> {
    const results: Record<string, number | null> = {};

    for (const aoi of aoiList) {
        results[aoi.id] = null;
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

export type DrawAOIOptions = {
    isDashed?: boolean;
    colors?: Array<{ fill: string; stroke: string }>;
    clearCanvas?: boolean;
};

export function drawPolygonAOIs(
    aoiList: PolygonAOI[], 
    canvasId?: string, 
    imageId?: string, 
    options: DrawAOIOptions = {}
): void {
    const canvasIds = canvasId ? [canvasId] : ["aoi-fix", "aoi-heat"];
    const imageIds = imageId ? [imageId] : ["stimulus-fix", "stimulus-heat"];
    
    const defaultColors = options.colors || [
        { fill: "rgba(153, 255, 153, 0.30)", stroke: "rgba(204, 102, 0, 0.9)" }
    ];

    const autoColors = [
        { fill: "rgba(255, 99, 132, 0.25)", stroke: "rgba(255, 99, 132, 0.9)" },
        { fill: "rgba(54, 162, 235, 0.25)", stroke: "rgba(54, 162, 235, 0.9)" },
        { fill: "rgba(255, 206, 86, 0.25)", stroke: "rgba(255, 206, 86, 0.9)" },
        { fill: "rgba(75, 192, 192, 0.25)", stroke: "rgba(75, 192, 192, 0.9)" },
        { fill: "rgba(153, 102, 255, 0.25)", stroke: "rgba(153, 102, 255, 0.9)" },
        { fill: "rgba(255, 159, 64, 0.25)", stroke: "rgba(255, 159, 64, 0.9)" },
        { fill: "rgba(199, 199, 199, 0.25)", stroke: "rgba(199, 199, 199, 0.9)" },
        { fill: "rgba(83, 102, 255, 0.25)", stroke: "rgba(83, 102, 255, 0.9)" }
    ];

    const colors = options.isDashed ? autoColors : defaultColors;
    const shouldClear = options.clearCanvas !== false;
    
    for (let i = 0; i < canvasIds.length; i++) {
        // Ne pas redimensionner le canvas si on ne veut pas l'effacer
        const canvas = setupCanvas(imageIds[i], canvasIds[i], shouldClear);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            console.error(`Impossible d'obtenir le contexte 2D pour ${canvasIds[i]}`);
            continue;
        }

        const img = document.getElementById(imageIds[i]) as HTMLImageElement;
        const scaleX = canvas.width / img.naturalWidth;
        const scaleY = canvas.height / img.naturalHeight;

        if (shouldClear) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, canvas.width, canvas.height);
        ctx.clip();

        ctx.lineWidth = options.isDashed ? 3 : 2;
        ctx.font = "16px sans-serif";
        ctx.textBaseline = "top";

        for (let aoiIdx = 0; aoiIdx < aoiList.length; aoiIdx++) {
            const aoi = aoiList[aoiIdx];
            const vertices = aoi.vertices;
            if (vertices.length < 3) continue;

            const color = colors[aoiIdx % colors.length];

            ctx.beginPath();
            ctx.moveTo(vertices[0].x * scaleX, vertices[0].y * scaleY);
            for (let j = 1; j < vertices.length; j++) {
                ctx.lineTo(vertices[j].x * scaleX, vertices[j].y * scaleY);
            }
            ctx.closePath();

            ctx.fillStyle = color.fill;
            ctx.fill();

            ctx.strokeStyle = color.stroke;
            if (options.isDashed) {
                ctx.setLineDash([8, 4]);
            }
            ctx.stroke();
            ctx.setLineDash([]);

            const centerX = vertices.reduce((sum, v) => sum + v.x, 0) / vertices.length * scaleX;
            const centerY = vertices.reduce((sum, v) => sum + v.y, 0) / vertices.length * scaleY;

            ctx.font = "bold 14px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            const labelText = aoi.id;
            const textWidth = ctx.measureText(labelText).width;

            ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
            ctx.fillRect(centerX - textWidth / 2 - 8, centerY - 12, textWidth + 16, 24);

            ctx.fillStyle = "#fff";
            ctx.fillText(labelText, centerX, centerY);
        }

        ctx.restore();
    }
}

export function drawAOIHistogram(
    aoiTimes: Record<string, number>,
    totalFixationTime: number
): void {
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

    const entries = Object.entries(aoiTimes);
    if (entries.length === 0) return;

    const totalTime = totalFixationTime;

    if (totalTime <= 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = "16px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Aucune fixation", canvas.width / 2, canvas.height / 2);
        return;
    }

    const normalized = entries.map(([id, t]) => ({
        id,
        time: t,
        proportion: t / totalTime
    }));

    const marginLeft = 60;
    const marginRight = 20;
    const marginTop = 20;
    const marginBottom = 60;

    const plotWidth = canvas.width - marginLeft - marginRight;
    const plotHeight = canvas.height - marginTop - marginBottom;

    const n = normalized.length;
    const barGap = 10;
    const barWidth = Math.max(10, (plotWidth - barGap * (n - 1)) / n);

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "black";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(marginLeft, marginTop);
    ctx.lineTo(marginLeft, marginTop + plotHeight);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(marginLeft, marginTop + plotHeight);
    ctx.lineTo(marginLeft + plotWidth, marginTop + plotHeight);
    ctx.stroke();

    ctx.font = "12px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    const yTicks = [0, 0.25, 0.5, 0.75, 1];
    for (const v of yTicks) {
        const y = marginTop + plotHeight * (1 - v);
        ctx.beginPath();
        ctx.moveTo(marginLeft - 5, y);
        ctx.lineTo(marginLeft, y);
        ctx.stroke();
        ctx.fillText((v * 100).toFixed(0) + " %", marginLeft - 8, y);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const maxBarHeight = plotHeight;

    normalized.forEach((item, index) => {
        const x = marginLeft + index * (barWidth + barGap);
        const barHeight = item.proportion * maxBarHeight;
        const y = marginTop + plotHeight - barHeight;

        ctx.fillStyle = "rgba(0, 120, 255, 0.7)";
        ctx.fillRect(x, y, barWidth, barHeight);

        ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
        ctx.strokeRect(x, y, barWidth, barHeight);

        const labelY = marginTop + plotHeight + 5;
        ctx.save();
        ctx.translate(x + barWidth / 2, labelY);
        ctx.rotate(0);
        ctx.fillStyle = "black";
        ctx.fillText(item.id, 0, 0);
        ctx.restore();

        ctx.textBaseline = "bottom";
        ctx.fillStyle = "black";
        ctx.fillText(
            (item.proportion * 100).toFixed(1) + "%",
            x + barWidth / 2,
            y - 2
        );
        ctx.textBaseline = "top";
    });

    ctx.font = "14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(
        "Proportion du temps de fixation par AOI (sur le total image)",
        canvas.width / 2,
        2
    );
}

export function renamePredefinedAOIs(aois: PolygonAOI[]): PolygonAOI[] {
    return aois.map((aoi, index) => ({
        ...aoi,
        id: `AOIp${index + 1}`
    }));
}

// ============================================================================
// ALGORITHME DBSCAN POUR DÉTECTION AUTOMATIQUE DES AOI
// ============================================================================

type ClusterLabel = number;

function euclideanDistance(p1: Point, p2: Point): number {
    const dx = p1.x - p2.x;
    const dy = p1.y - p2.y;
    return Math.sqrt(dx * dx + dy * dy);
}

function regionQuery(points: Point[], pointIdx: number, epsilon: number): number[] {
    const neighbors: number[] = [];
    const p = points[pointIdx];

    for (let i = 0; i < points.length; i++) {
        if (euclideanDistance(p, points[i]) <= epsilon) {
            neighbors.push(i);
        }
    }

    return neighbors;
}

export function dbscan(points: Point[], epsilon: number, minPoints: number): ClusterLabel[] {
    const n = points.length;
    const labels: ClusterLabel[] = new Array(n).fill(-2);
    let clusterId = 0;

    for (let i = 0; i < n; i++) {
        if (labels[i] !== -2) continue;

        const neighbors = regionQuery(points, i, epsilon);

        if (neighbors.length < minPoints) {
            labels[i] = -1;
            continue;
        }

        labels[i] = clusterId;

        const seedSet = [...neighbors];
        let j = 0;

        while (j < seedSet.length) {
            const q = seedSet[j];

            if (labels[q] === -1) {
                labels[q] = clusterId;
            }

            if (labels[q] !== -2) {
                j++;
                continue;
            }

            labels[q] = clusterId;

            const qNeighbors = regionQuery(points, q, epsilon);

            if (qNeighbors.length >= minPoints) {
                for (const neighbor of qNeighbors) {
                    if (!seedSet.includes(neighbor)) {
                        seedSet.push(neighbor);
                    }
                }
            }

            j++;
        }

        clusterId++;
    }

    return labels;
}

export type AutoAOI = PolygonAOI & {
    fixationCount: number;
    totalDuration: number;
    centroid: Point;
};

export function detectAutoAOIs(
    fixations: Fixation[],
    epsilon: number = 100,
    minPoints: number = 3,
    padding: number = 20
): AutoAOI[] {
    if (fixations.length < minPoints) return [];

    const points: Point[] = fixations.map(f => ({ x: f.x, y: f.y }));

    const labels = dbscan(points, epsilon, minPoints);

    const clusters: Map<number, Fixation[]> = new Map();

    for (let i = 0; i < labels.length; i++) {
        const label = labels[i];
        if (label === -1) continue;

        if (!clusters.has(label)) {
            clusters.set(label, []);
        }
        clusters.get(label)!.push(fixations[i]);
    }

    const autoAOIs: AutoAOI[] = [];

    clusters.forEach((clusterFixations, clusterId) => {
        if (clusterFixations.length < 3) return;

        const clusterPoints = clusterFixations.map(f => ({ x: f.x, y: f.y }));

        let hull = grahamScan(clusterPoints);

        if (hull.length < 3) {
            const minX = Math.min(...clusterPoints.map(p => p.x));
            const maxX = Math.max(...clusterPoints.map(p => p.x));
            const minY = Math.min(...clusterPoints.map(p => p.y));
            const maxY = Math.max(...clusterPoints.map(p => p.y));

            hull = [
                { x: minX, y: minY },
                { x: maxX, y: minY },
                { x: maxX, y: maxY },
                { x: minX, y: maxY }
            ];
        }

        const centroid = {
            x: clusterPoints.reduce((sum, p) => sum + p.x, 0) / clusterPoints.length,
            y: clusterPoints.reduce((sum, p) => sum + p.y, 0) / clusterPoints.length
        };

        const paddedHull = hull.map(p => {
            const dx = p.x - centroid.x;
            const dy = p.y - centroid.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist === 0) return p;

            const scale = (dist + padding) / dist;
            return {
                x: centroid.x + dx * scale,
                y: centroid.y + dy * scale
            };
        });

        const totalDuration = clusterFixations.reduce(
            (sum, f) => sum + (f.endTime - f.startTime),
            0
        );

        autoAOIs.push({
            id: `AUTO_${clusterId + 1}`,
            vertices: paddedHull,
            fixationCount: clusterFixations.length,
            totalDuration,
            centroid
        });
    });

    autoAOIs.sort((a, b) => b.fixationCount - a.fixationCount);

    autoAOIs.forEach((aoi, idx) => {
        aoi.id = `autoAOI${idx + 1}`;
    });

    return autoAOIs;
}