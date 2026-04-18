import type { Fixation, Point } from "./types.js";

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Computes the Euclidean distance between two points.
 */
export function euclideanDistance(p1: Point, p2: Point): number {
    const dx = p1.x - p2.x;
    const dy = p1.y - p2.y;
    return Math.sqrt(dx * dx + dy * dy);
}

// ============================================================================
// STATISTICS TYPES
// ============================================================================

export type Saccade = {
    startFixation: number;  // start fixation index
    endFixation: number;    // end fixation index
    distance: number;       // Euclidean distance (px)
    duration: number;       // saccade duration (ms)
    velocity: number;       // average velocity (px/ms)
    amplitude: number;      // amplitude in pixels (alias for distance)
    direction: number;      // direction in radians (0 = right, pi/2 = up)
};


export type ScanpathMetrics = {
    totalLength: number;           // total scanpath length (px)
    convexHullArea: number;        // convex hull area (px²)
    meanSaccadeLength: number;     // mean saccade length
    meanSaccadeVelocity: number;   // mean saccade velocity
    fixationToSaccadeRatio: number; // fixation time / saccade time ratio
};

export type SpatialDistribution = {
    centerOfGravity: Point;        // fixation center of gravity
    dispersion: number;            // spatial dispersion (standard deviation)
    coverage: number;              // explored area (via convex hull)
};


// ============================================================================
// SACCADE DETECTION
// ============================================================================

/**
 * Detects saccades between consecutive fixations.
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
        const direction = Math.atan2(-dy, dx); // -dy because y increases downward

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
// SCANPATH METRICS
// ============================================================================

/**
 * Computes scanpath (visual scan path) metrics.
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

    const totalLength = saccades.reduce((sum, s) => sum + s.distance, 0);

    const points = fixations.map(f => ({ x: f.x, y: f.y }));
    const convexHullArea = computeConvexHullArea(points);

    const meanSaccadeLength = saccades.length > 0
        ? saccades.reduce((sum, s) => sum + s.distance, 0) / saccades.length
        : 0;

    const meanSaccadeVelocity = saccades.length > 0
        ? saccades.reduce((sum, s) => sum + s.velocity, 0) / saccades.length
        : 0;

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
// SPATIAL DISTRIBUTION
// ============================================================================

/**
 * Analyzes the spatial distribution of fixations.
 */
export function computeSpatialDistribution(fixations: Fixation[]): SpatialDistribution {
    if (fixations.length === 0) {
        return {
            centerOfGravity: { x: 0, y: 0 },
            dispersion: 0,
            coverage: 0
        };
    }

    // Duration-weighted center of gravity
    const totalDuration = fixations.reduce((sum, f) => sum + (f.endTime - f.startTime), 0);

    if (totalDuration === 0) {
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

    // Weighted spatial dispersion (standard deviation)
    const cog = { x: cogX, y: cogY };
    const variance = fixations.reduce((sum, f) => {
        const dist = euclideanDistance(f, cog);
        return sum + dist * dist * (f.endTime - f.startTime);
    }, 0) / totalDuration;
    const dispersion = Math.sqrt(variance);

    // Coverage (convex hull area)
    const points = fixations.map(f => ({ x: f.x, y: f.y }));
    const coverage = computeConvexHullArea(points);

    return {
        centerOfGravity: { x: cogX, y: cogY },
        dispersion,
        coverage
    };
}


// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Computes the convex hull area of a set of points using the Graham scan algorithm.
 */
export function computeConvexHullArea(points: Point[]): number {
    if (points.length < 3) return 0;

    const hull = grahamScan(points);

    // Shoelace formula for polygon area
    let area = 0;
    for (let i = 0; i < hull.length; i++) {
        const j = (i + 1) % hull.length;
        area += hull[i].x * hull[j].y;
        area -= hull[j].x * hull[i].y;
    }
    return Math.abs(area) / 2;
}

/**
 * Graham scan algorithm for computing the convex hull.
 */
export function grahamScan(points: Point[]): Point[] {
    if (points.length < 3) return [...points];

    // Find the lowest point (leftmost in case of tie)
    let lowest = points[0];
    for (const p of points) {
        if (p.y > lowest.y || (p.y === lowest.y && p.x < lowest.x)) {
            lowest = p;
        }
    }

    // Sort points by polar angle relative to the lowest point
    const sorted = [...points].sort((a, b) => {
        if (a.x === lowest.x && a.y === lowest.y) return -1;
        if (b.x === lowest.x && b.y === lowest.y) return 1;

        const angleA = Math.atan2(a.y - lowest.y, a.x - lowest.x);
        const angleB = Math.atan2(b.y - lowest.y, b.x - lowest.x);

        if (angleA !== angleB) return angleA - angleB;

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
 * Computes the cross product to determine the orientation of three points.
 */
function crossProduct(o: Point, a: Point, b: Point): number {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}
