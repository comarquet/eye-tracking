import type { Fixation, Point, PolygonAOI } from "./types.js";

// ============================================================================
// ALGORITHME DBSCAN
// ============================================================================

type ClusterLabel = number; // -1 = bruit, 0+ = cluster ID

/**
 * Calcule la distance euclidienne entre deux points
 */
function euclideanDistance(p1: Point, p2: Point): number {
    const dx = p1.x - p2.x;
    const dy = p1.y - p2.y;
    return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Trouve tous les voisins d'un point dans un rayon epsilon
 */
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

/**
 * Algorithme DBSCAN (Density-Based Spatial Clustering of Applications with Noise)
 *
 * @param points Liste de points à clusteriser
 * @param epsilon Rayon de voisinage (en pixels)
 * @param minPoints Nombre minimum de points pour former un cluster
 * @returns Tableau des labels de cluster (-1 = bruit, 0+ = ID du cluster)
 */
export function dbscan(points: Point[], epsilon: number, minPoints: number): ClusterLabel[] {
    const n = points.length;
    const labels: ClusterLabel[] = new Array(n).fill(-2); // -2 = non visité
    let clusterId = 0;

    for (let i = 0; i < n; i++) {
        if (labels[i] !== -2) continue; // Déjà visité

        const neighbors = regionQuery(points, i, epsilon);

        if (neighbors.length < minPoints) {
            labels[i] = -1; // Bruit
            continue;
        }

        // Nouveau cluster
        labels[i] = clusterId;

        // Expansion du cluster
        const seedSet = [...neighbors];
        let j = 0;

        while (j < seedSet.length) {
            const q = seedSet[j];

            if (labels[q] === -1) {
                // Point de bruit devient bordure
                labels[q] = clusterId;
            }

            if (labels[q] !== -2) {
                j++;
                continue;
            }

            labels[q] = clusterId;

            const qNeighbors = regionQuery(points, q, epsilon);

            if (qNeighbors.length >= minPoints) {
                // Ajouter les nouveaux voisins au seedSet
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

// ============================================================================
// ENVELOPPE CONVEXE (Graham Scan)
// ============================================================================

/**
 * Calcule le produit vectoriel de OA et OB
 */
function cross(O: Point, A: Point, B: Point): number {
    return (A.x - O.x) * (B.y - O.y) - (A.y - O.y) * (B.x - O.x);
}

/**
 * Calcule l'enveloppe convexe d'un ensemble de points (algorithme de Graham)
 */
function convexHull(points: Point[]): Point[] {
    if (points.length < 3) return [...points];

    // Trier par x, puis par y
    const sorted = [...points].sort((a, b) => a.x === b.x ? a.y - b.y : a.x - b.x);

    // Construire la partie inférieure
    const lower: Point[] = [];
    for (const p of sorted) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
            lower.pop();
        }
        lower.push(p);
    }

    // Construire la partie supérieure
    const upper: Point[] = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
        const p = sorted[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
            upper.pop();
        }
        upper.push(p);
    }

    // Retirer le dernier point de chaque moitié (il est répété)
    lower.pop();
    upper.pop();

    return [...lower, ...upper];
}

// ============================================================================
// DÉTECTION AUTOMATIQUE DES AOI
// ============================================================================

export type AutoAOI = PolygonAOI & {
    fixationCount: number;
    totalDuration: number;
    centroid: Point;
};

/**
 * Détecte automatiquement les aires d'intérêt à partir des fixations
 * en utilisant le clustering DBSCAN
 *
 * @param fixations Liste des fixations détectées
 * @param epsilon Rayon de voisinage pour DBSCAN (en pixels)
 * @param minPoints Nombre minimum de fixations pour former une AOI
 * @param padding Marge autour de l'enveloppe convexe (en pixels)
 * @returns Liste des AOI détectées automatiquement
 */
export function detectAutoAOIs(
    fixations: Fixation[],
    epsilon: number = 100,
    minPoints: number = 3,
    padding: number = 20
): AutoAOI[] {
    if (fixations.length < minPoints) return [];

    // Convertir les fixations en points
    const points: Point[] = fixations.map(f => ({ x: f.x, y: f.y }));

    // Appliquer DBSCAN
    const labels = dbscan(points, epsilon, minPoints);

    // Regrouper les fixations par cluster
    const clusters: Map<number, Fixation[]> = new Map();

    for (let i = 0; i < labels.length; i++) {
        const label = labels[i];
        if (label === -1) continue; // Ignorer le bruit

        if (!clusters.has(label)) {
            clusters.set(label, []);
        }
        clusters.get(label)!.push(fixations[i]);
    }

    // Générer les AOI pour chaque cluster
    const autoAOIs: AutoAOI[] = [];

    clusters.forEach((clusterFixations, clusterId) => {
        if (clusterFixations.length < 3) return; // Pas assez pour une enveloppe

        const clusterPoints = clusterFixations.map(f => ({ x: f.x, y: f.y }));

        // Calculer l'enveloppe convexe
        let hull = convexHull(clusterPoints);

        // Si seulement 2 points, créer un rectangle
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

        // Ajouter le padding (expansion depuis le centroïde)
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

        // Calculer les métriques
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

    // Trier par nombre de fixations (décroissant)
    autoAOIs.sort((a, b) => b.fixationCount - a.fixationCount);

    // Renommer les AOI par ordre d'importance
    autoAOIs.forEach((aoi, idx) => {
        aoi.id = `autoAOI${idx + 1}`;
    });

    return autoAOIs;
}

/**
 * Dessine les AOI détectées automatiquement avec un style distinct
 */
export function drawAutoAOIs(
    autoAOIs: AutoAOI[],
    canvasId: string,
    imageId: string
): void {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    const img = document.getElementById(imageId) as HTMLImageElement;

    if (!canvas || !img) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const scaleX = canvas.width / img.naturalWidth;
    const scaleY = canvas.height / img.naturalHeight;

    // Clipper le dessin aux dimensions du canvas
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();

    // Palette de couleurs pour les AOI
    const colors = [
        { fill: "rgba(255, 99, 132, 0.25)", stroke: "rgba(255, 99, 132, 0.9)" },
        { fill: "rgba(54, 162, 235, 0.25)", stroke: "rgba(54, 162, 235, 0.9)" },
        { fill: "rgba(255, 206, 86, 0.25)", stroke: "rgba(255, 206, 86, 0.9)" },
        { fill: "rgba(75, 192, 192, 0.25)", stroke: "rgba(75, 192, 192, 0.9)" },
        { fill: "rgba(153, 102, 255, 0.25)", stroke: "rgba(153, 102, 255, 0.9)" },
        { fill: "rgba(255, 159, 64, 0.25)", stroke: "rgba(255, 159, 64, 0.9)" },
        { fill: "rgba(199, 199, 199, 0.25)", stroke: "rgba(199, 199, 199, 0.9)" },
        { fill: "rgba(83, 102, 255, 0.25)", stroke: "rgba(83, 102, 255, 0.9)" }
    ];

    autoAOIs.forEach((aoi, idx) => {
        const color = colors[idx % colors.length];
        const vertices = aoi.vertices;

        if (vertices.length < 3) return;

        // Dessiner le polygone
        ctx.beginPath();
        ctx.moveTo(vertices[0].x * scaleX, vertices[0].y * scaleY);

        for (let i = 1; i < vertices.length; i++) {
            ctx.lineTo(vertices[i].x * scaleX, vertices[i].y * scaleY);
        }

        ctx.closePath();
        ctx.fillStyle = color.fill;
        ctx.fill();
        ctx.strokeStyle = color.stroke;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 4]); // Ligne pointillée pour distinguer des AOI manuelles
        ctx.stroke();
        ctx.setLineDash([]);

        // Dessiner le label avec le nom de l'AOI
        const labelX = aoi.centroid.x * scaleX;
        const labelY = aoi.centroid.y * scaleY;

        ctx.font = "bold 14px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        // Fond du label
        const labelText = aoi.id;
        const textWidth = ctx.measureText(labelText).width;

        ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
        ctx.fillRect(labelX - textWidth / 2 - 8, labelY - 12, textWidth + 16, 24);

        // Texte
        ctx.fillStyle = "#fff";
        ctx.fillText(labelText, labelX, labelY);
    });

    ctx.restore();
}

/**
 * Calcule le temps avant la première fixation dans chaque AOI automatique
 */
export function computeTimeToFirstFixationForAutoAOI(
    fixations: Fixation[],
    autoAOIs: AutoAOI[]
): Record<string, number | null> {
    const results: Record<string, number | null> = {};

    for (const aoi of autoAOIs) {
        results[aoi.id] = null; // null = jamais fixé
    }

    for (const f of fixations) {
        const p: Point = { x: f.x, y: f.y };
        for (const aoi of autoAOIs) {
            if (results[aoi.id] === null && pointInPolygon(p, aoi.vertices)) {
                results[aoi.id] = f.startTime;
            }
        }
    }

    return results;
}

/**
 * Calcule le temps total de fixation dans chaque AOI automatique
 */
export function computeAutoAOITimes(
    fixations: Fixation[],
    autoAOIs: AutoAOI[]
): Record<string, number> {
    const results: Record<string, number> = {};

    for (const aoi of autoAOIs) {
        results[aoi.id] = 0;
    }

    for (const f of fixations) {
        const p: Point = { x: f.x, y: f.y };
        for (const aoi of autoAOIs) {
            if (pointInPolygon(p, aoi.vertices)) {
                results[aoi.id] += f.endTime - f.startTime;
            }
        }
    }

    return results;
}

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
