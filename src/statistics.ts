import type { GazePoint, Fixation, Point, PolygonAOI } from "./types.js";

// ============================================================================
// TYPES POUR LES STATISTIQUES
// ============================================================================

export type Saccade = {
    startFixation: number; // index de la fixation de départ
    endFixation: number;   // index de la fixation d'arrivée
    distance: number;      // distance euclidienne (px)
    duration: number;      // durée de la saccade (ms)
    velocity: number;      // vitesse moyenne (px/ms)
    amplitude: number;     // amplitude angulaire (degrés, si distance écran connue)
    direction: number;     // direction en radians (0 = droite, π/2 = haut)
};

export type FixationStatistics = {
    count: number;
    totalDuration: number;
    meanDuration: number;
    medianDuration: number;
    stdDevDuration: number;
    minDuration: number;
    maxDuration: number;
};

export type ScanpathMetrics = {
    totalLength: number;           // longueur totale du scanpath (px)
    convexHullArea: number;        // aire de l'enveloppe convexe (px²)
    meanSaccadeLength: number;     // longueur moyenne des saccades
    meanSaccadeVelocity: number;   // vitesse moyenne des saccades
    fixationToSaccadeRatio: number; // ratio temps fixation / temps saccade
};

export type SpatialDistribution = {
    centerOfGravity: Point;        // centre de gravité des fixations
    dispersion: number;            // dispersion spatiale (écart-type)
    coverage: number;              // surface explorée (via convex hull)
};

export type FirstFixationMetrics = {
    fixation: Fixation | null;
    aoiId: string | null;          // AOI de la première fixation
    latency: number;               // temps avant la première fixation (ms)
};

// ============================================================================
// DÉTECTION DE FIXATIONS (I-VT - Velocity Threshold)
// ============================================================================

/**
 * Détecte les fixations avec l'algorithme I-VT (Velocity-Threshold)
 * Alternative à l'algorithme I-DT déjà implémenté dans fixations.ts
 *
 * @param points Points de regard triés par temps
 * @param velocityThreshold Seuil de vélocité en px/ms (ex: 0.03 pour 30 px/s)
 * @param minDurationMs Durée minimale d'une fixation en ms
 */
export function computeFixationsIVT(
    points: GazePoint[],
    velocityThreshold: number = 0.03, // 30 px/s par défaut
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
        const duration = endTime - startTime;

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
// DÉTECTION DE SACCADES
// ============================================================================

/**
 * Détecte les saccades entre fixations consécutives
 * Une saccade est le mouvement rapide entre deux fixations
 */
export function computeSaccades(fixations: Fixation[]): Saccade[] {
    const saccades: Saccade[] = [];

    for (let i = 1; i < fixations.length; i++) {
        const start = fixations[i - 1];
        const end = fixations[i];

        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const duration = end.startTime - start.endTime;
        const velocity = duration > 0 ? distance / duration : 0;
        const direction = Math.atan2(-dy, dx); // -dy car y augmente vers le bas

        saccades.push({
            startFixation: i - 1,
            endFixation: i,
            distance,
            duration,
            velocity,
            amplitude: distance, // On pourrait convertir en degrés si on connaît la distance écran
            direction
        });
    }

    return saccades;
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

    const durations = fixations.map(f => f.endTime - f.startTime);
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

// ============================================================================
// MÉTRIQUES DE SCANPATH
// ============================================================================

/**
 * Calcule les métriques du scanpath (chemin de balayage visuel)
 */
export function computeScanpathMetrics(
    fixations: Fixation[],
    saccades: Saccade[]
): ScanpathMetrics {
    if (fixations.length === 0) {
        return {
            totalLength: 0,
            convexHullArea: 0,
            meanSaccadeLength: 0,
            meanSaccadeVelocity: 0,
            fixationToSaccadeRatio: 0
        };
    }

    // Longueur totale du scanpath
    const totalLength = saccades.reduce((sum, s) => sum + s.distance, 0);

    // Aire de l'enveloppe convexe
    const points = fixations.map(f => ({ x: f.x, y: f.y }));
    const convexHullArea = computeConvexHullArea(points);

    // Moyennes des saccades
    const meanSaccadeLength = saccades.length > 0
        ? saccades.reduce((sum, s) => sum + s.distance, 0) / saccades.length
        : 0;

    const meanSaccadeVelocity = saccades.length > 0
        ? saccades.reduce((sum, s) => sum + s.velocity, 0) / saccades.length
        : 0;

    // Ratio temps fixation / temps saccade
    const totalFixationTime = fixations.reduce((sum, f) => sum + (f.endTime - f.startTime), 0);
    const totalSaccadeTime = saccades.reduce((sum, s) => sum + s.duration, 0);
    const fixationToSaccadeRatio = totalSaccadeTime > 0 ? totalFixationTime / totalSaccadeTime : 0;

    return {
        totalLength,
        convexHullArea,
        meanSaccadeLength,
        meanSaccadeVelocity,
        fixationToSaccadeRatio
    };
}

// ============================================================================
// DISTRIBUTION SPATIALE
// ============================================================================

/**
 * Analyse la distribution spatiale des fixations
 */
export function computeSpatialDistribution(fixations: Fixation[]): SpatialDistribution {
    if (fixations.length === 0) {
        return {
            centerOfGravity: { x: 0, y: 0 },
            dispersion: 0,
            coverage: 0
        };
    }

    // Centre de gravité (pondéré par la durée)
    const totalDuration = fixations.reduce((sum, f) => sum + (f.endTime - f.startTime), 0);
    const cogX = fixations.reduce((sum, f) => sum + f.x * (f.endTime - f.startTime), 0) / totalDuration;
    const cogY = fixations.reduce((sum, f) => sum + f.y * (f.endTime - f.startTime), 0) / totalDuration;

    // Dispersion (écart-type spatial pondéré)
    const variance = fixations.reduce((sum, f) => {
        const dx = f.x - cogX;
        const dy = f.y - cogY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        return sum + dist * dist * (f.endTime - f.startTime);
    }, 0) / totalDuration;
    const dispersion = Math.sqrt(variance);

    // Couverture (aire de l'enveloppe convexe)
    const points = fixations.map(f => ({ x: f.x, y: f.y }));
    const coverage = computeConvexHullArea(points);

    return {
        centerOfGravity: { x: cogX, y: cogY },
        dispersion,
        coverage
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

/**
 * Calcule l'aire de l'enveloppe convexe (convex hull) d'un ensemble de points
 * Utilise l'algorithme de Graham scan
 */
function computeConvexHullArea(points: Point[]): number {
    if (points.length < 3) return 0;

    const hull = grahamScan(points);

    // Calcul de l'aire par la formule du lacet (shoelace formula)
    let area = 0;
    for (let i = 0; i < hull.length; i++) {
        const j = (i + 1) % hull.length;
        area += hull[i].x * hull[j].y;
        area -= hull[j].x * hull[i].y;
    }
    return Math.abs(area) / 2;
}

/**
 * Algorithme de Graham scan pour calculer l'enveloppe convexe
 */
function grahamScan(points: Point[]): Point[] {
    if (points.length < 3) return [...points];

    // Trouver le point le plus bas (et le plus à gauche en cas d'égalité)
    let lowest = points[0];
    for (const p of points) {
        if (p.y > lowest.y || (p.y === lowest.y && p.x < lowest.x)) {
            lowest = p;
        }
    }

    // Trier les points par angle polaire par rapport au point le plus bas
    const sorted = [...points].sort((a, b) => {
        if (a === lowest) return -1;
        if (b === lowest) return 1;

        const angleA = Math.atan2(a.y - lowest.y, a.x - lowest.x);
        const angleB = Math.atan2(b.y - lowest.y, b.x - lowest.x);

        if (angleA !== angleB) return angleA - angleB;

        // En cas d'égalité d'angle, prendre le plus proche
        const distA = Math.sqrt((a.x - lowest.x) ** 2 + (a.y - lowest.y) ** 2);
        const distB = Math.sqrt((b.x - lowest.x) ** 2 + (b.y - lowest.y) ** 2);
        return distA - distB;
    });

    const hull: Point[] = [];

    for (const p of sorted) {
        while (hull.length >= 2 && crossProduct(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) {
            hull.pop();
        }
        hull.push(p);
    }

    return hull;
}

/**
 * Calcule le produit vectoriel pour déterminer l'orientation de trois points
 */
function crossProduct(o: Point, a: Point, b: Point): number {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

// ============================================================================
// ANALYSE COMPARATIVE AOI
// ============================================================================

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
// COMPARAISON DE FIXATIONS
// ============================================================================

export type FixationMatch = {
    algorithmFixation: Fixation;
    authorFixation: Fixation | null;
    spatialDistance: number;
    temporalOverlap: number;
};

export type FixationComparison = {
    algorithmCount: number;
    authorCount: number;
    matchedCount: number;
    unmatchedAlgorithm: number;
    unmatchedAuthor: number;
    spatialAccuracy: number;
    temporalAccuracy: number;
    meanSpatialDistance: number;
    meanDurationDifference: number;
    matches: FixationMatch[];
};

/**
 * Compare les fixations détectées par l'algorithme avec celles des auteurs
 * @param algorithmFixations Fixations détectées par notre algorithme
 * @param authorFixations Fixations détectées par les auteurs
 * @param spatialThreshold Seuil de distance spatiale pour considérer une correspondance (px)
 * @param temporalThreshold Seuil de chevauchement temporel pour considérer une correspondance (ratio entre 0 et 1)
 */
export function compareFixations(
    algorithmFixations: Fixation[],
    authorFixations: Fixation[],
    spatialThreshold: number = 50,
    temporalThreshold: number = 0.5
): FixationComparison {
    const matches: FixationMatch[] = [];
    const matchedAuthorIndices = new Set<number>();

    for (const algFix of algorithmFixations) {
        let bestMatch: { authorFix: Fixation; distance: number; overlap: number } | null = null;
        let bestMatchIndex = -1;

        for (let i = 0; i < authorFixations.length; i++) {
            const authFix = authorFixations[i];

            const dx = algFix.x - authFix.x;
            const dy = algFix.y - authFix.y;
            const spatialDistance = Math.sqrt(dx * dx + dy * dy);

            const overlapStart = Math.max(algFix.startTime, authFix.startTime);
            const overlapEnd = Math.min(algFix.endTime, authFix.endTime);
            const overlapDuration = Math.max(0, overlapEnd - overlapStart);
            const algDuration = algFix.endTime - algFix.startTime;
            const authDuration = authFix.endTime - authFix.startTime;
            const temporalOverlap = overlapDuration / Math.max(algDuration, authDuration);

            if (spatialDistance <= spatialThreshold && temporalOverlap >= temporalThreshold) {
                if (!bestMatch || spatialDistance < bestMatch.distance) {
                    bestMatch = { authorFix: authFix, distance: spatialDistance, overlap: temporalOverlap };
                    bestMatchIndex = i;
                }
            }
        }

        if (bestMatch) {
            matches.push({
                algorithmFixation: algFix,
                authorFixation: bestMatch.authorFix,
                spatialDistance: bestMatch.distance,
                temporalOverlap: bestMatch.overlap
            });
            matchedAuthorIndices.add(bestMatchIndex);
        } else {
            matches.push({
                algorithmFixation: algFix,
                authorFixation: null,
                spatialDistance: Infinity,
                temporalOverlap: 0
            });
        }
    }

    const matchedCount = matches.filter(m => m.authorFixation !== null).length;
    const unmatchedAlgorithm = matches.filter(m => m.authorFixation === null).length;
    const unmatchedAuthor = authorFixations.length - matchedAuthorIndices.size;

    const spatialAccuracy = algorithmFixations.length > 0 ? matchedCount / algorithmFixations.length : 0;
    const temporalAccuracy = authorFixations.length > 0 ? matchedCount / authorFixations.length : 0;

    const validMatches = matches.filter(m => m.authorFixation !== null);
    const meanSpatialDistance = validMatches.length > 0
        ? validMatches.reduce((sum, m) => sum + m.spatialDistance, 0) / validMatches.length
        : 0;

    const meanDurationDifference = validMatches.length > 0
        ? validMatches.reduce((sum, m) => {
            const algDur = m.algorithmFixation.endTime - m.algorithmFixation.startTime;
            const authDur = m.authorFixation!.endTime - m.authorFixation!.startTime;
            return sum + Math.abs(algDur - authDur);
        }, 0) / validMatches.length
        : 0;

    return {
        algorithmCount: algorithmFixations.length,
        authorCount: authorFixations.length,
        matchedCount,
        unmatchedAlgorithm,
        unmatchedAuthor,
        spatialAccuracy,
        temporalAccuracy,
        meanSpatialDistance,
        meanDurationDifference,
        matches
    };
}
