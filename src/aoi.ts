import type { Fixation, Point, PolygonAOI } from "./types.js";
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