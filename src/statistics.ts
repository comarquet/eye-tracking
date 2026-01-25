import type { Fixation, Point } from "./types.js";

// ============================================================================
// FONCTIONS UTILITAIRES
// ============================================================================

/**
 * Calcule la distance euclidienne entre deux points
 */
export function euclideanDistance(p1: Point, p2: Point): number {
    const dx = p1.x - p2.x;
    const dy = p1.y - p2.y;
    return Math.sqrt(dx * dx + dy * dy);
}

// ============================================================================
// TYPES POUR LES STATISTIQUES
// ============================================================================

export type Saccade = {
    startFixation: number; // index de la fixation de départ
    endFixation: number;   // index de la fixation d'arrivée
    distance: number;      // distance euclidienne (px)
    duration: number;      // durée de la saccade (ms)
    velocity: number;      // vitesse moyenne (px/ms)
    amplitude: number;     // amplitude en pixels (alias de distance)
    direction: number;     // direction en radians (0 = droite, pi/2 = haut)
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


// ============================================================================
// DÉTECTION DE SACCADES
// ============================================================================

/**
 * Détecte les saccades entre fixations consécutives
 */
export function computeSaccades(fixations: Fixation[]): Saccade[] {
    const saccades: Saccade[] = [];

    for (let i = 1; i < fixations.length; i++) {
        const start = fixations[i - 1];
        const end = fixations[i];

        const distance = euclideanDistance(start, end);
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const duration = end.startTime - start.endTime;
        const velocity = duration > 0 ? distance / duration : 0;
        const direction = Math.atan2(-dy, dx); // -dy car y augmente vers le bas

        saccades.push({
            startFixation: i - 1,
            endFixation: i,
            distance,
            duration,
            velocity,
            amplitude: distance,
            direction
        });
    }

    return saccades;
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

    // Protection contre division par zéro si toutes les fixations ont une durée nulle
    if (totalDuration === 0) {
        // Fallback: moyenne simple non pondérée
        const cogX = fixations.reduce((sum, f) => sum + f.x, 0) / fixations.length;
        const cogY = fixations.reduce((sum, f) => sum + f.y, 0) / fixations.length;
        const points = fixations.map(f => ({ x: f.x, y: f.y }));
        return {
            centerOfGravity: { x: cogX, y: cogY },
            dispersion: 0,
            coverage: computeConvexHullArea(points)
        };
    }

    const cogX = fixations.reduce((sum, f) => sum + f.x * (f.endTime - f.startTime), 0) / totalDuration;
    const cogY = fixations.reduce((sum, f) => sum + f.y * (f.endTime - f.startTime), 0) / totalDuration;

    // Dispersion (écart-type spatial pondéré)
    const cog = { x: cogX, y: cogY };
    const variance = fixations.reduce((sum, f) => {
        const dist = euclideanDistance(f, cog);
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


// ============================================================================
// FONCTIONS UTILITAIRES
// ============================================================================

/**
 * Calcule l'aire de l'enveloppe convexe (convex hull) d'un ensemble de points
 * Utilise l'algorithme de Graham scan
 */
export function computeConvexHullArea(points: Point[]): number {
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
export function grahamScan(points: Point[]): Point[] {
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
        if (a.x === lowest.x && a.y === lowest.y) return -1;
        if (b.x === lowest.x && b.y === lowest.y) return 1;

        const angleA = Math.atan2(a.y - lowest.y, a.x - lowest.x);
        const angleB = Math.atan2(b.y - lowest.y, b.x - lowest.x);

        if (angleA !== angleB) return angleA - angleB;

        // En cas d'égalité d'angle, prendre le plus proche
        const distA = euclideanDistance(a, lowest);
        const distB = euclideanDistance(b, lowest);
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


