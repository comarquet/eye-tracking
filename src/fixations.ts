import type { GazePoint, Fixation, Point, PolygonAOI } from "./types.js";
import { pointInPolygon, initializeAOIMap } from "./aoi.js";
import { euclideanDistance } from "./statistics.js";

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

        const center = { x: sumX / cluster.length, y: sumY / cluster.length };
        const dist = euclideanDistance(p, center);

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
        const dt = p.t - prev.t;

        if (dt === 0) {
            cluster.push(p);
            continue;
        }

        const velocity = euclideanDistance(p, prev) / dt;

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

// ============================================================================
// GMM (Gaussian Mixture Model) pour l'initialisation
// ============================================================================

type GMMResult = {
    means: [number, number];
    variances: [number, number];
    weights: [number, number];
    responsibilities: number[][]; // responsibilities[t][k] = P(z=k | x_t)
};

/**
 * Initialise le GMM avec k-means++ pour une meilleure convergence
 */
function kmeansppInit(data: number[], k: number): number[] {
    if (data.length === 0) return [0, 1];

    const centers: number[] = [];

    // Premier centre: aléatoire
    centers.push(data[Math.floor(Math.random() * data.length)]);

    // Centres suivants: probabilité proportionnelle à D(x)²
    for (let i = 1; i < k; i++) {
        const distances = data.map(x => {
            const minDist = Math.min(...centers.map(c => Math.abs(x - c)));
            return minDist * minDist;
        });
        const totalDist = distances.reduce((a, b) => a + b, 0);

        if (totalDist === 0) {
            centers.push(data[Math.floor(Math.random() * data.length)]);
            continue;
        }

        // Tirage proportionnel aux distances
        let r = Math.random() * totalDist;
        for (let j = 0; j < data.length; j++) {
            r -= distances[j];
            if (r <= 0) {
                centers.push(data[j]);
                break;
            }
        }
        if (centers.length <= i) {
            centers.push(data[data.length - 1]);
        }
    }

    return centers;
}

/**
 * GMM 1D à 2 composantes avec algorithme EM
 */
function fitGMM(data: number[], maxIterations: number = 20): GMMResult {
    const n = data.length;
    if (n === 0) {
        return {
            means: [0, 1],
            variances: [1, 1],
            weights: [0.5, 0.5],
            responsibilities: []
        };
    }

    // Initialisation avec k-means++
    const initCenters = kmeansppInit(data, 2);
    let means: [number, number] = [initCenters[0], initCenters[1]];
    let variances: [number, number] = [1, 1];
    let weights: [number, number] = [0.5, 0.5];

    // Calculer les variances initiales basées sur l'assignation k-means
    const assignments = data.map(x =>
        Math.abs(x - means[0]) < Math.abs(x - means[1]) ? 0 : 1
    );
    for (let k = 0; k < 2; k++) {
        const cluster = data.filter((_, i) => assignments[i] === k);
        if (cluster.length > 1) {
            const mean = cluster.reduce((a, b) => a + b, 0) / cluster.length;
            means[k] = mean;
            variances[k] = Math.max(
                cluster.reduce((s, x) => s + (x - mean) ** 2, 0) / cluster.length,
                0.01
            );
        }
    }

    let responsibilities: number[][] = Array.from({ length: n }, () => [0, 0]);

    // EM iterations
    for (let iter = 0; iter < maxIterations; iter++) {
        // E-step: calculer les responsabilités
        for (let i = 0; i < n; i++) {
            const x = data[i];
            const p0 = weights[0] * gaussianPdf(x, means[0], variances[0]);
            const p1 = weights[1] * gaussianPdf(x, means[1], variances[1]);
            const total = p0 + p1;
            if (total > 0) {
                responsibilities[i][0] = p0 / total;
                responsibilities[i][1] = p1 / total;
            } else {
                responsibilities[i][0] = 0.5;
                responsibilities[i][1] = 0.5;
            }
        }

        // M-step: mettre à jour les paramètres
        for (let k = 0; k < 2; k++) {
            const Nk = responsibilities.reduce((s, r) => s + r[k], 0);
            if (Nk > 0) {
                // Nouveau poids
                weights[k] = Nk / n;

                // Nouvelle moyenne
                const newMean = responsibilities.reduce((s, r, i) => s + r[k] * data[i], 0) / Nk;
                means[k] = newMean;

                // Nouvelle variance
                const newVar = responsibilities.reduce((s, r, i) => s + r[k] * (data[i] - newMean) ** 2, 0) / Nk;
                variances[k] = Math.max(newVar, 0.01);
            }
        }

        // Normaliser les poids
        const wSum = weights[0] + weights[1];
        weights[0] /= wSum;
        weights[1] /= wSum;
    }

    return { means, variances, weights, responsibilities };
}

// ============================================================================
// Dirichlet et initialisation data-driven
// ============================================================================

/**
 * Génère un échantillon de la loi Gamma(alpha, 1) en utilisant
 * l'algorithme de Marsaglia et Tsang
 */
function sampleGamma(alpha: number): number {
    if (alpha < 1) {
        // Pour alpha < 1, utiliser la transformation
        return sampleGamma(1 + alpha) * Math.pow(Math.random(), 1 / alpha);
    }

    const d = alpha - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);

    while (true) {
        let x: number, v: number;
        do {
            // Box-Muller pour générer une normale standard
            const u1 = Math.random();
            const u2 = Math.random();
            x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
            v = 1 + c * x;
        } while (v <= 0);

        v = v * v * v;
        const u = Math.random();

        if (u < 1 - 0.0331 * (x * x) * (x * x)) {
            return d * v;
        }

        if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) {
            return d * v;
        }
    }
}

/**
 * Génère un échantillon de la loi de Dirichlet
 * @param alphas Paramètres de concentration
 * @returns Vecteur de probabilités sommant à 1
 */
function sampleDirichlet(alphas: number[]): number[] {
    const samples = alphas.map(a => sampleGamma(a));
    const sum = samples.reduce((a, b) => a + b, 0);
    return samples.map(s => s / sum);
}

/**
 * Ajoute du bruit Dirichlet à un vecteur de probabilités
 * @param probs Probabilités originales
 * @param concentration Force de concentration (plus élevé = moins de bruit)
 */
function addDirichletNoise(probs: number[], concentration: number): number[] {
    // Les alphas sont proportionnels aux probabilités originales
    const alphas = probs.map(p => Math.max(p * concentration, 0.1));
    return sampleDirichlet(alphas);
}

/**
 * Estime empiriquement pi et A à partir d'une séquence d'états
 * avec lissage par pseudo-comptes
 */
function estimatePiAndA(
    states: number[],
    pseudoCount: number = 1
): { pi: [number, number]; A: [[number, number], [number, number]] } {
    if (states.length === 0) {
        return {
            pi: [0.5, 0.5],
            A: [[0.5, 0.5], [0.5, 0.5]]
        };
    }

    // Estimer pi à partir du premier état (avec pseudo-comptes)
    const piCounts: [number, number] = [pseudoCount, pseudoCount];
    piCounts[states[0]] += 1;
    const piSum = piCounts[0] + piCounts[1];
    const pi: [number, number] = [piCounts[0] / piSum, piCounts[1] / piSum];

    // Compter les transitions (avec pseudo-comptes)
    const transitionCounts: [[number, number], [number, number]] = [
        [pseudoCount, pseudoCount],
        [pseudoCount, pseudoCount]
    ];

    for (let t = 0; t < states.length - 1; t++) {
        const from = states[t];
        const to = states[t + 1];
        transitionCounts[from][to] += 1;
    }

    // Normaliser pour obtenir A
    const A: [[number, number], [number, number]] = [[0, 0], [0, 0]];
    for (let i = 0; i < 2; i++) {
        const rowSum = transitionCounts[i][0] + transitionCounts[i][1];
        A[i][0] = transitionCounts[i][0] / rowSum;
        A[i][1] = transitionCounts[i][1] / rowSum;
    }

    return { pi, A };
}

/**
 * Initialise le modèle HMM avec GMM + estimation empirique de pi/A
 */
function initializeHMMWithGMM(velocities: number[], gmmResult: GMMResult): {
    baseModel: HMMModel;
    states: number[];
} {
    // Ordonner les composantes: μ₀ < μ₁ (fixation = basse vélocité)
    let idx0 = 0, idx1 = 1;
    if (gmmResult.means[0] > gmmResult.means[1]) {
        idx0 = 1;
        idx1 = 0;
    }

    const emissions: [[number, number], [number, number]] = [
        [gmmResult.means[idx0], gmmResult.variances[idx0]],
        [gmmResult.means[idx1], gmmResult.variances[idx1]]
    ];

    // Hard assignment: séquence d'états basée sur argmax des responsabilités
    const states = gmmResult.responsibilities.map(r =>
        r[idx0] >= r[idx1] ? 0 : 1
    );

    // Estimer pi et A empiriquement
    const { pi, A } = estimatePiAndA(states);

    return {
        baseModel: { pi, A, emissions },
        states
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
 *
 * Initialisation améliorée:
 * 1. GMM 1D à 2 composantes sur les vélocités (avec k-means++ init)
 * 2. Ordonnancement des composantes (μ faible = fixation)
 * 3. Estimation empirique de π et A à partir de la séquence GMM
 * 4. Multistart avec bruit Dirichlet sur π et A
 * 5. Sélection du meilleur modèle par log-vraisemblance
 *
 * @param points Points de regard
 * @param minDurationMs Durée minimale d'une fixation en ms
 * @param emIterations Nombre d'itérations Baum-Welch pour l'apprentissage
 * @param numRestarts Nombre de restarts avec bruit Dirichlet (5-10 recommandé)
 * @param dirichletConcentration Concentration du bruit Dirichlet (plus élevé = moins de bruit)
 */
export function computeFixationsHMM(
    points: GazePoint[],
    minDurationMs: number = 80,
    emIterations: number = 10,
    numRestarts: number = 10,
    dirichletConcentration: number = 10
): Fixation[] {
    if (points.length < 3) return [];

    const sorted = [...points].sort((a, b) => a.t - b.t);

    // Calculer les vélocités entre points consécutifs
    const velocities: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const dt = curr.t - prev.t;
        const velocity = dt > 0 ? euclideanDistance(curr, prev) / dt : 0;
        velocities.push(velocity);
    }

    // Étape 1: Ajuster un GMM 1D à 2 composantes
    const gmmResult = fitGMM(velocities, 20);

    // Étape 2-4: Initialiser le HMM avec le GMM (ordonnancement + estimation empirique)
    const { baseModel } = initializeHMMWithGMM(velocities, gmmResult);

    // Étape 5: Multistart avec bruit Dirichlet
    let bestModel: HMMModel | null = null;
    let bestLogLikelihood = -Infinity;

    for (let restart = 0; restart < numRestarts; restart++) {
        // Ajouter du bruit Dirichlet à π et A
        const noisyPi = addDirichletNoise(
            baseModel.pi,
            dirichletConcentration
        ) as [number, number];

        const noisyA: [[number, number], [number, number]] = [
            addDirichletNoise(baseModel.A[0], dirichletConcentration) as [number, number],
            addDirichletNoise(baseModel.A[1], dirichletConcentration) as [number, number]
        ];

        const model: HMMModel = {
            pi: noisyPi,
            A: noisyA,
            emissions: baseModel.emissions
        };

        // Entraîner avec Baum-Welch
        const trainedModel = baumWelch(velocities, model, emIterations);

        // Calculer la log-vraisemblance
        const logLikelihood = computeLogLikelihood(velocities, trainedModel);

        // Garder le meilleur modèle
        if (logLikelihood > bestLogLikelihood) {
            bestLogLikelihood = logLikelihood;
            bestModel = trainedModel;
        }
    }

    // S'assurer qu'on a un modèle valide
    if (!bestModel) {
        bestModel = baumWelch(velocities, baseModel, emIterations);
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
 * Compte le nombre de fixations par AOI
 */
export function computeFixationCountPerAOI(
    fixations: Fixation[],
    aoiList: PolygonAOI[]
): Record<string, number> {
    const results = initializeAOIMap(aoiList, 0);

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