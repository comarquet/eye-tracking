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

// ============================================================================
// UTILITAIRE COMMUN POUR LES ALGORITHMES DE FIXATION
// ============================================================================

/**
 * Fonction utilitaire pour finaliser un cluster de points et créer une fixation
 * si la durée minimale est atteinte.
 *
 * @param cluster Le cluster de points à traiter
 * @param minDurationMs Durée minimale en ms pour créer une fixation
 * @param fixations Tableau de fixations à remplir
 * @param indexRef Objet contenant l'index courant (passé par référence)
 */
function flushCluster(
    cluster: GazePoint[],
    minDurationMs: number,
    fixations: Fixation[],
    indexRef: { value: number }
): void {
    if (cluster.length === 0) return;

    const startTime = cluster[0].t;
    const endTime = cluster[cluster.length - 1].t;
    const duration = endTime - startTime;

    if (duration >= minDurationMs) {
        const cx = cluster.reduce((sum, p) => sum + p.x, 0) / cluster.length;
        const cy = cluster.reduce((sum, p) => sum + p.y, 0) / cluster.length;
        fixations.push({ x: cx, y: cy, startTime, endTime, index: indexRef.value++ });
    }
}

// ============================================================================
// ALGORITHME I-DT
// ============================================================================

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
    const indexRef = { value: 1 };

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
            flushCluster(cluster, minDurationMs, fixations, indexRef);
            cluster = [p];
            sumX = p.x;
            sumY = p.y;
        }
    }

    flushCluster(cluster, minDurationMs, fixations, indexRef);
    return fixations;
}

// ============================================================================
// ALGORITHME I-VT
// ============================================================================

export function computeFixationsIVT(
    points: GazePoint[],
    velocityThreshold: number = 0.03,
    minDurationMs: number = 80
): Fixation[] {
    if (points.length < 2) return [];

    const sorted = [...points].sort((a, b) => a.t - b.t);
    const fixations: Fixation[] = [];
    let cluster: GazePoint[] = [];
    const indexRef = { value: 1 };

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
            flushCluster(cluster, minDurationMs, fixations, indexRef);
            cluster = [];
            cluster.push(p);
        }
    }

    flushCluster(cluster, minDurationMs, fixations, indexRef);
    return fixations;
}

// ============================================================================
// ALGORITHME HMM
// ============================================================================

/**
 * Modèle HMM à 2 états pour la classification fixation/saccade
 * État 0 = Fixation, État 1 = Saccade
 */
type HMMModel = {
    // Probabilités initiales [P(Fixation), P(Saccade)]
    pi: [number, number];
    // Matrice de transition [état_from][état_to]
    A: [[number, number], [number, number]];
    // Paramètres des distributions gaussiennes pour les émissions
    // [mean, variance] pour chaque état
    emissions: [[number, number], [number, number]];
};

/**
 * Calcule la densité de probabilité gaussienne
 */
function gaussianPdf(x: number, mean: number, variance: number): number {
    if (variance <= 0) variance = 0.0001;
    const diff = x - mean;
    return Math.exp(-0.5 * (diff * diff) / variance) / Math.sqrt(2 * Math.PI * variance);
}

/**
 * Initialise le modèle HMM avec des valeurs basées sur le seuil de vélocité
 */
function initializeHMM(velocities: number[], initialThreshold: number): HMMModel {
    // Séparer les vélocités en deux groupes basé sur le seuil initial
    const lowVelocities = velocities.filter(v => v <= initialThreshold);
    const highVelocities = velocities.filter(v => v > initialThreshold);

    // Calculer les moyennes et variances pour chaque groupe
    const computeStats = (arr: number[]): [number, number] => {
        if (arr.length === 0) return [0, 1];
        const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
        const variance = arr.reduce((s, v) => s + (v - mean) ** 2, 0) / arr.length || 0.01;
        return [mean, Math.max(variance, 0.01)];
    };

    const [fixMean, fixVar] = computeStats(lowVelocities.length > 0 ? lowVelocities : [initialThreshold / 2]);
    const [sacMean, sacVar] = computeStats(highVelocities.length > 0 ? highVelocities : [initialThreshold * 2]);

    return {
        // Probabilités initiales: plus probable de commencer par une fixation
        pi: [0.7, 0.3],
        // Matrice de transition: tendance à rester dans le même état
        A: [
            [0.9, 0.1],  // De Fixation: 90% reste, 10% vers Saccade
            [0.4, 0.6]   // De Saccade: 40% vers Fixation, 60% reste
        ],
        emissions: [
            [fixMean, fixVar],   // Fixation: basse vélocité
            [sacMean, sacVar]    // Saccade: haute vélocité
        ]
    };
}

/**
 * Algorithme Forward pour calculer les probabilités alpha
 * alpha[t][i] = P(O1...Ot, qt=i | lambda)
 * Retourne aussi les facteurs de scaling pour le calcul de la log-vraisemblance
 */
function forward(observations: number[], model: HMMModel): { alpha: number[][], scalingFactors: number[] } {
    const T = observations.length;
    const alpha: number[][] = Array.from({ length: T }, () => [0, 0]);
    const scalingFactors: number[] = [];

    // Initialisation
    for (let i = 0; i < 2; i++) {
        alpha[0][i] = model.pi[i] * gaussianPdf(observations[0], model.emissions[i][0], model.emissions[i][1]);
    }

    // Normalisation pour éviter les underflows
    let sum = alpha[0][0] + alpha[0][1];
    scalingFactors.push(sum);
    if (sum > 0) {
        alpha[0][0] /= sum;
        alpha[0][1] /= sum;
    }

    // Récursion
    for (let t = 1; t < T; t++) {
        for (let j = 0; j < 2; j++) {
            let acc = 0;
            for (let i = 0; i < 2; i++) {
                acc += alpha[t - 1][i] * model.A[i][j];
            }
            alpha[t][j] = acc * gaussianPdf(observations[t], model.emissions[j][0], model.emissions[j][1]);
        }

        // Normalisation
        sum = alpha[t][0] + alpha[t][1];
        scalingFactors.push(sum);
        if (sum > 0) {
            alpha[t][0] /= sum;
            alpha[t][1] /= sum;
        }
    }

    return { alpha, scalingFactors };
}

/**
 * Calcule la log-vraisemblance du modèle pour les observations données
 * log P(O|lambda) = sum log(c_t) où c_t sont les facteurs de normalisation
 */
function computeLogLikelihood(observations: number[], model: HMMModel): number {
    const { scalingFactors } = forward(observations, model);
    let logLikelihood = 0;
    for (const c of scalingFactors) {
        if (c > 0) {
            logLikelihood += Math.log(c);
        } else {
            return -Infinity;
        }
    }
    return logLikelihood;
}

/**
 * Algorithme Backward pour calculer les probabilités beta
 * beta[t][i] = P(Ot+1...OT | qt=i, lambda)
 * Utilise les scalingFactors du forward pour une normalisation cohérente
 */
function backward(observations: number[], model: HMMModel, scalingFactors: number[]): number[][] {
    const T = observations.length;
    const beta: number[][] = Array.from({ length: T }, () => [0, 0]);

    // Initialisation
    beta[T - 1][0] = 1;
    beta[T - 1][1] = 1;

    // Récursion
    for (let t = T - 2; t >= 0; t--) {
        for (let i = 0; i < 2; i++) {
            let acc = 0;
            for (let j = 0; j < 2; j++) {
                acc += model.A[i][j] * gaussianPdf(observations[t + 1], model.emissions[j][0], model.emissions[j][1]) * beta[t + 1][j];
            }
            beta[t][i] = acc;
        }

        // Normalisation avec le scaling factor du forward (c[t+1])
        const c = scalingFactors[t + 1];
        if (c > 0) {
            beta[t][0] /= c;
            beta[t][1] /= c;
        }
    }

    return beta;
}

/**
 * Algorithme Baum-Welch pour l'apprentissage des paramètres du HMM
 */
function baumWelch(observations: number[], model: HMMModel, iterations: number = 10): HMMModel {
    const T = observations.length;
    if (T < 2) return model;

    let currentModel = { ...model };

    for (let iter = 0; iter < iterations; iter++) {
        const { alpha, scalingFactors } = forward(observations, currentModel);
        const beta = backward(observations, currentModel, scalingFactors);

        // Calculer gamma[t][i] = P(qt=i | O, lambda)
        const gamma: number[][] = Array.from({ length: T }, () => [0, 0]);
        for (let t = 0; t < T; t++) {
            const sum = alpha[t][0] * beta[t][0] + alpha[t][1] * beta[t][1];
            if (sum > 0) {
                gamma[t][0] = (alpha[t][0] * beta[t][0]) / sum;
                gamma[t][1] = (alpha[t][1] * beta[t][1]) / sum;
            } else {
                gamma[t][0] = 0.5;
                gamma[t][1] = 0.5;
            }
        }

        // Calculer xi[t][i][j] = P(qt=i, qt+1=j | O, lambda)
        const xi: number[][][] = Array.from({ length: T - 1 }, () => [[0, 0], [0, 0]]);
        for (let t = 0; t < T - 1; t++) {
            let denom = 0;
            for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 2; j++) {
                    denom += alpha[t][i] * currentModel.A[i][j] *
                        gaussianPdf(observations[t + 1], currentModel.emissions[j][0], currentModel.emissions[j][1]) *
                        beta[t + 1][j];
                }
            }

            for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 2; j++) {
                    if (denom > 0) {
                        xi[t][i][j] = (alpha[t][i] * currentModel.A[i][j] *
                            gaussianPdf(observations[t + 1], currentModel.emissions[j][0], currentModel.emissions[j][1]) *
                            beta[t + 1][j]) / denom;
                    } else {
                        xi[t][i][j] = 0.25;
                    }
                }
            }
        }

        // Mettre à jour les paramètres
        // Probabilités initiales
        const newPi: [number, number] = [gamma[0][0], gamma[0][1]];

        // Matrice de transition
        const newA: [[number, number], [number, number]] = [[0, 0], [0, 0]];
        for (let i = 0; i < 2; i++) {
            let gammaSum = 0;
            for (let t = 0; t < T - 1; t++) {
                gammaSum += gamma[t][i];
            }
            for (let j = 0; j < 2; j++) {
                let xiSum = 0;
                for (let t = 0; t < T - 1; t++) {
                    xiSum += xi[t][i][j];
                }
                newA[i][j] = gammaSum > 0 ? xiSum / gammaSum : 0.5;
            }
        }

        // Paramètres d'émission (moyenne et variance des gaussiennes)
        const newEmissions: [[number, number], [number, number]] = [[0, 0], [0, 0]];
        for (let i = 0; i < 2; i++) {
            let gammaSum = 0;
            let weightedSum = 0;
            for (let t = 0; t < T; t++) {
                gammaSum += gamma[t][i];
                weightedSum += gamma[t][i] * observations[t];
            }
            const mean = gammaSum > 0 ? weightedSum / gammaSum : currentModel.emissions[i][0];

            let varianceSum = 0;
            for (let t = 0; t < T; t++) {
                varianceSum += gamma[t][i] * (observations[t] - mean) ** 2;
            }
            const variance = gammaSum > 0 ? Math.max(varianceSum / gammaSum, 0.01) : currentModel.emissions[i][1];

            newEmissions[i] = [mean, variance];
        }

        currentModel = {
            pi: newPi,
            A: newA,
            emissions: newEmissions
        };
    }

    return currentModel;
}

/**
 * Algorithme de Viterbi pour trouver la séquence d'états la plus probable
 * Retourne un tableau de 0 (Fixation) ou 1 (Saccade) pour chaque observation
 */
function viterbi(observations: number[], model: HMMModel): number[] {
    const T = observations.length;
    if (T === 0) return [];

    // delta[t][i] = max P(q1...qt-1, qt=i, O1...Ot | lambda)
    const delta: number[][] = Array.from({ length: T }, () => [0, 0]);
    // psi[t][i] = argmax pour backtracking
    const psi: number[][] = Array.from({ length: T }, () => [0, 0]);

    // Initialisation (en log pour éviter les underflows)
    for (let i = 0; i < 2; i++) {
        const prob = model.pi[i] * gaussianPdf(observations[0], model.emissions[i][0], model.emissions[i][1]);
        delta[0][i] = prob > 0 ? Math.log(prob) : -Infinity;
        psi[0][i] = 0;
    }

    // Récursion
    for (let t = 1; t < T; t++) {
        for (let j = 0; j < 2; j++) {
            let maxVal = -Infinity;
            let maxIdx = 0;

            for (let i = 0; i < 2; i++) {
                const val = delta[t - 1][i] + Math.log(model.A[i][j] + 1e-10);
                if (val > maxVal) {
                    maxVal = val;
                    maxIdx = i;
                }
            }

            const emissionProb = gaussianPdf(observations[t], model.emissions[j][0], model.emissions[j][1]);
            delta[t][j] = maxVal + (emissionProb > 0 ? Math.log(emissionProb) : -Infinity);
            psi[t][j] = maxIdx;
        }
    }

    // Backtracking
    const states: number[] = new Array(T);
    states[T - 1] = delta[T - 1][0] > delta[T - 1][1] ? 0 : 1;

    for (let t = T - 2; t >= 0; t--) {
        states[t] = psi[t + 1][states[t + 1]];
    }

    return states;
}

/**
 * Détecte les fixations avec l'algorithme HMM (Hidden Markov Model)
 * Utilise un modèle à 2 états (Fixation/Saccade) avec émissions gaussiennes
 * Effectue plusieurs restarts avec une grille régulière de seuils de vélocité
 *
 * @param points Points de regard
 * @param velocityMin Seuil de vélocité minimum pour la grille (px/ms)
 * @param velocityMax Seuil de vélocité maximum pour la grille (px/ms)
 * @param minDurationMs Durée minimale d'une fixation en ms
 * @param emIterations Nombre d'itérations Baum-Welch pour l'apprentissage
 * @param numRestarts Nombre de points dans la grille de seuils (minimum 1)
 */
export function computeFixationsHMM(
    points: GazePoint[],
    velocityMin: number = 0.01,
    velocityMax: number = 1.0,
    minDurationMs: number = 80,
    emIterations: number = 10,
    numRestarts: number = 50
): Fixation[] {
    if (points.length < 3) return [];

    const sorted = [...points].sort((a, b) => a.t - b.t);

    // Calculer les vélocités entre points consécutifs
    const velocities: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const dt = curr.t - prev.t;
        const velocity = dt > 0 ? Math.sqrt(dx * dx + dy * dy) / dt : 0;
        velocities.push(velocity);
    }

    // Créer une grille régulière de seuils de vélocité
    const velocityThresholds: number[] = [];
    if (numRestarts === 1) {
        velocityThresholds.push((velocityMin + velocityMax) / 2);
    } else {
        for (let i = 0; i < numRestarts; i++) {
            const threshold = velocityMin + (i / (numRestarts - 1)) * (velocityMax - velocityMin);
            velocityThresholds.push(threshold);
        }
    }

    // Multi-restart : essayer chaque seuil de la grille et garder le meilleur modèle
    let bestModel: HMMModel | null = null;
    let bestLogLikelihood = -Infinity;

    for (const threshold of velocityThresholds) {
        // Initialiser avec ce seuil
        let model = initializeHMM(velocities, threshold);

        // Entraîner le modèle
        model = baumWelch(velocities, model, emIterations);

        // Calculer la log-vraisemblance
        const logLikelihood = computeLogLikelihood(velocities, model);

        // Garder le meilleur modèle
        if (logLikelihood > bestLogLikelihood) {
            bestLogLikelihood = logLikelihood;
            bestModel = model;
        }
    }

    // S'assurer qu'on a un modèle valide
    if (!bestModel) {
        const midThreshold = (velocityMin + velocityMax) / 2;
        bestModel = initializeHMM(velocities, midThreshold);
        bestModel = baumWelch(velocities, bestModel, emIterations);
    }

    // Classifier avec Viterbi en utilisant le meilleur modèle
    const states = viterbi(velocities, bestModel);

    // Convertir les états en fixations
    // Note: states[i] correspond à la transition entre sorted[i] et sorted[i+1]
    // On considère qu'un point fait partie d'une fixation si son état sortant est 0 (Fixation)
    const fixations: Fixation[] = [];
    let cluster: GazePoint[] = [];
    const indexRef = { value: 1 };

    for (let i = 0; i < states.length; i++) {
        const state = states[i];
        const point = sorted[i + 1]; // Le point correspondant à cette transition

        if (state === 0) {
            // Fixation
            if (cluster.length === 0) {
                cluster.push(sorted[i]); // Ajouter le point précédent aussi
            }
            cluster.push(point);
        } else {
            // Saccade
            flushCluster(cluster, minDurationMs, fixations, indexRef);
            cluster = [];
        }
    }

    flushCluster(cluster, minDurationMs, fixations, indexRef);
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

    // Écart-type (estimateur sans biais avec N-1)
    const variance = durations.length > 1
        ? durations.reduce((sum, d) => sum + Math.pow(d - meanDuration, 2), 0) / (durations.length - 1)
        : 0;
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

    // Clipper le dessin aux dimensions du canvas
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();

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

    ctx.restore();
}