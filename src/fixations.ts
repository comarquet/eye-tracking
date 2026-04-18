import type { GazePoint, Fixation, Point, PolygonAOI } from "./types.js";
import { pointInPolygon, initializeAOIMap } from "./aoi.js";
import { euclideanDistance } from "./statistics.js";

// ============================================================================
// FIXATION TYPES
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
// COMMON UTILITY FOR FIXATION ALGORITHMS
// ============================================================================

/**
 * Finalizes a cluster of points and creates a fixation if the minimum
 * duration is reached.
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
// I-DT ALGORITHM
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
// I-VT ALGORITHM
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
// HMM ALGORITHM
// ============================================================================

/**
 * 2-state HMM model for fixation/saccade classification.
 * State 0 = Fixation, State 1 = Saccade
 */
type HMMModel = {
    pi: [number, number];
    A: [[number, number], [number, number]];
    emissions: [[number, number], [number, number]];
};

/**
 * Computes the Gaussian probability density function.
 */
function gaussianPdf(x: number, mean: number, variance: number): number {
    if (variance <= 0) variance = 0.0001;
    const diff = x - mean;
    return Math.exp(-0.5 * (diff * diff) / variance) / Math.sqrt(2 * Math.PI * variance);
}

// ============================================================================
// GMM (Gaussian Mixture Model) FOR INITIALIZATION
// ============================================================================

type GMMResult = {
    means: [number, number];
    variances: [number, number];
    weights: [number, number];
    responsibilities: number[][];
};

/**
 * Initializes the GMM with k-means++ for better convergence.
 */
function kmeansppInit(data: number[], k: number): number[] {
    if (data.length === 0) return [0, 1];

    const centers: number[] = [];

    centers.push(data[Math.floor(Math.random() * data.length)]);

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
 * 1D GMM with 2 components using the EM algorithm.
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

    const initCenters = kmeansppInit(data, 2);
    let means: [number, number] = [initCenters[0], initCenters[1]];
    let variances: [number, number] = [1, 1];
    let weights: [number, number] = [0.5, 0.5];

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

    for (let iter = 0; iter < maxIterations; iter++) {
        // E-step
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

        // M-step
        for (let k = 0; k < 2; k++) {
            const Nk = responsibilities.reduce((s, r) => s + r[k], 0);
            if (Nk > 0) {
                weights[k] = Nk / n;
                const newMean = responsibilities.reduce((s, r, i) => s + r[k] * data[i], 0) / Nk;
                means[k] = newMean;
                const newVar = responsibilities.reduce((s, r, i) => s + r[k] * (data[i] - newMean) ** 2, 0) / Nk;
                variances[k] = Math.max(newVar, 0.01);
            }
        }

        const wSum = weights[0] + weights[1];
        weights[0] /= wSum;
        weights[1] /= wSum;
    }

    return { means, variances, weights, responsibilities };
}

// ============================================================================
// DIRICHLET AND DATA-DRIVEN INITIALIZATION
// ============================================================================

/**
 * Generates a sample from the Gamma(alpha, 1) distribution using
 * the Marsaglia and Tsang algorithm.
 */
function sampleGamma(alpha: number): number {
    if (alpha < 1) {
        return sampleGamma(1 + alpha) * Math.pow(Math.random(), 1 / alpha);
    }

    const d = alpha - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);

    while (true) {
        let x: number, v: number;
        do {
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
 * Generates a sample from the Dirichlet distribution.
 */
function sampleDirichlet(alphas: number[]): number[] {
    const samples = alphas.map(a => sampleGamma(a));
    const sum = samples.reduce((a, b) => a + b, 0);
    return samples.map(s => s / sum);
}

/**
 * Adds Dirichlet noise to a probability vector.
 * @param concentration Higher values produce less noise.
 */
function addDirichletNoise(probs: number[], concentration: number): number[] {
    const alphas = probs.map(p => Math.max(p * concentration, 0.1));
    return sampleDirichlet(alphas);
}

/**
 * Empirically estimates pi and A from a state sequence
 * with pseudo-count smoothing.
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

    const piCounts: [number, number] = [pseudoCount, pseudoCount];
    piCounts[states[0]] += 1;
    const piSum = piCounts[0] + piCounts[1];
    const pi: [number, number] = [piCounts[0] / piSum, piCounts[1] / piSum];

    const transitionCounts: [[number, number], [number, number]] = [
        [pseudoCount, pseudoCount],
        [pseudoCount, pseudoCount]
    ];

    for (let t = 0; t < states.length - 1; t++) {
        const from = states[t];
        const to = states[t + 1];
        transitionCounts[from][to] += 1;
    }

    const A: [[number, number], [number, number]] = [[0, 0], [0, 0]];
    for (let i = 0; i < 2; i++) {
        const rowSum = transitionCounts[i][0] + transitionCounts[i][1];
        A[i][0] = transitionCounts[i][0] / rowSum;
        A[i][1] = transitionCounts[i][1] / rowSum;
    }

    return { pi, A };
}

/**
 * Initializes the HMM model using GMM + empirical estimation of pi/A.
 */
function initializeHMMWithGMM(velocities: number[], gmmResult: GMMResult): {
    baseModel: HMMModel;
    states: number[];
} {
    let idx0 = 0, idx1 = 1;
    if (gmmResult.means[0] > gmmResult.means[1]) {
        idx0 = 1;
        idx1 = 0;
    }

    const emissions: [[number, number], [number, number]] = [
        [gmmResult.means[idx0], gmmResult.variances[idx0]],
        [gmmResult.means[idx1], gmmResult.variances[idx1]]
    ];

    const states = gmmResult.responsibilities.map(r =>
        r[idx0] >= r[idx1] ? 0 : 1
    );

    const { pi, A } = estimatePiAndA(states);

    return {
        baseModel: { pi, A, emissions },
        states
    };
}

/**
 * Forward algorithm to compute alpha probabilities.
 * alpha[t][i] = P(O1...Ot, qt=i | lambda)
 * Also returns scaling factors for log-likelihood computation.
 */
function forward(observations: number[], model: HMMModel): { alpha: number[][], scalingFactors: number[] } {
    const T = observations.length;
    const alpha: number[][] = Array.from({ length: T }, () => [0, 0]);
    const scalingFactors: number[] = [];

    for (let i = 0; i < 2; i++) {
        alpha[0][i] = model.pi[i] * gaussianPdf(observations[0], model.emissions[i][0], model.emissions[i][1]);
    }

    let sum = alpha[0][0] + alpha[0][1];
    scalingFactors.push(sum);
    if (sum > 0) {
        alpha[0][0] /= sum;
        alpha[0][1] /= sum;
    }

    for (let t = 1; t < T; t++) {
        for (let j = 0; j < 2; j++) {
            let acc = 0;
            for (let i = 0; i < 2; i++) {
                acc += alpha[t - 1][i] * model.A[i][j];
            }
            alpha[t][j] = acc * gaussianPdf(observations[t], model.emissions[j][0], model.emissions[j][1]);
        }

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
 * Computes the log-likelihood of the model for the given observations.
 * log P(O|lambda) = sum log(c_t) where c_t are the normalization factors.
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
 * Backward algorithm to compute beta probabilities.
 * beta[t][i] = P(Ot+1...OT | qt=i, lambda)
 * Uses forward scaling factors for consistent normalization.
 */
function backward(observations: number[], model: HMMModel, scalingFactors: number[]): number[][] {
    const T = observations.length;
    const beta: number[][] = Array.from({ length: T }, () => [0, 0]);

    beta[T - 1][0] = 1;
    beta[T - 1][1] = 1;

    for (let t = T - 2; t >= 0; t--) {
        for (let i = 0; i < 2; i++) {
            let acc = 0;
            for (let j = 0; j < 2; j++) {
                acc += model.A[i][j] * gaussianPdf(observations[t + 1], model.emissions[j][0], model.emissions[j][1]) * beta[t + 1][j];
            }
            beta[t][i] = acc;
        }

        const c = scalingFactors[t + 1];
        if (c > 0) {
            beta[t][0] /= c;
            beta[t][1] /= c;
        }
    }

    return beta;
}

/**
 * Baum-Welch algorithm for HMM parameter learning.
 */
function baumWelch(observations: number[], model: HMMModel, iterations: number = 10): HMMModel {
    const T = observations.length;
    if (T < 2) return model;

    let currentModel = { ...model };

    for (let iter = 0; iter < iterations; iter++) {
        const { alpha, scalingFactors } = forward(observations, currentModel);
        const beta = backward(observations, currentModel, scalingFactors);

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

        const newPi: [number, number] = [gamma[0][0], gamma[0][1]];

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
 * Viterbi algorithm to find the most probable state sequence.
 * Returns an array of 0 (Fixation) or 1 (Saccade) for each observation.
 */
function viterbi(observations: number[], model: HMMModel): number[] {
    const T = observations.length;
    if (T === 0) return [];

    const delta: number[][] = Array.from({ length: T }, () => [0, 0]);
    const psi: number[][] = Array.from({ length: T }, () => [0, 0]);

    for (let i = 0; i < 2; i++) {
        const prob = model.pi[i] * gaussianPdf(observations[0], model.emissions[i][0], model.emissions[i][1]);
        delta[0][i] = prob > 0 ? Math.log(prob) : -Infinity;
        psi[0][i] = 0;
    }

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

    const states: number[] = new Array(T);
    states[T - 1] = delta[T - 1][0] > delta[T - 1][1] ? 0 : 1;

    for (let t = T - 2; t >= 0; t--) {
        states[t] = psi[t + 1][states[t + 1]];
    }

    return states;
}

/**
 * Detects fixations using the HMM (Hidden Markov Model) algorithm.
 * Uses a 2-state model (Fixation/Saccade) with Gaussian emissions.
 *
 * Improved initialization:
 * 1. 1D GMM with 2 components on velocities (k-means++ init)
 * 2. Component ordering (low mean = fixation)
 * 3. Empirical estimation of pi and A from the GMM sequence
 * 4. Multistart with Dirichlet noise on pi and A
 * 5. Best model selection by log-likelihood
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

    const velocities: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const dt = curr.t - prev.t;
        const velocity = dt > 0 ? euclideanDistance(curr, prev) / dt : 0;
        velocities.push(velocity);
    }

    const gmmResult = fitGMM(velocities, 20);

    const { baseModel } = initializeHMMWithGMM(velocities, gmmResult);

    let bestModel: HMMModel | null = null;
    let bestLogLikelihood = -Infinity;

    for (let restart = 0; restart < numRestarts; restart++) {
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

        const trainedModel = baumWelch(velocities, model, emIterations);
        const logLikelihood = computeLogLikelihood(velocities, trainedModel);

        if (logLikelihood > bestLogLikelihood) {
            bestLogLikelihood = logLikelihood;
            bestModel = trainedModel;
        }
    }

    if (!bestModel) {
        bestModel = baumWelch(velocities, baseModel, emIterations);
    }

    const states = viterbi(velocities, bestModel);

    // states[i] corresponds to the transition between sorted[i] and sorted[i+1].
    // A point is considered part of a fixation if its outgoing state is 0 (Fixation).
    const fixations: Fixation[] = [];
    let cluster: GazePoint[] = [];
    const indexRef = { value: 1 };

    for (let i = 0; i < states.length; i++) {
        const state = states[i];
        const point = sorted[i + 1];

        if (state === 0) {
            if (cluster.length === 0) {
                cluster.push(sorted[i]);
            }
            cluster.push(point);
        } else {
            flushCluster(cluster, minDurationMs, fixations, indexRef);
            cluster = [];
        }
    }

    flushCluster(cluster, minDurationMs, fixations, indexRef);
    return fixations;
}

// ============================================================================
// FIXATION STATISTICS
// ============================================================================

/**
 * Computes descriptive statistics for the fixations.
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

    const durations = fixations.map(f => (f.endTime - f.startTime));
    const totalDuration = durations.reduce((sum, d) => sum + d, 0);
    const meanDuration = totalDuration / durations.length;

    const sortedDurations = [...durations].sort((a, b) => a - b);
    const mid = Math.floor(sortedDurations.length / 2);
    const medianDuration = sortedDurations.length % 2 === 0
        ? (sortedDurations[mid - 1] + sortedDurations[mid]) / 2
        : sortedDurations[mid];

    // Unbiased standard deviation (N-1)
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
 * Finds the first fixation and computes its latency.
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
 * Counts the number of fixations per AOI.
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
