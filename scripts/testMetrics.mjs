import { readFileSync } from 'fs';
import { join } from 'path';

// ============================================================================
// METRICS TEST SCRIPT
// Imports and uses the ACTUAL application code to compute metrics
// on the test CSV files.
// ============================================================================

import {
    computeFixationsIDT,
    computeFixationsIVT,
    computeFixationStatistics,
    computeFirstFixation,
    computeTimeToFirstFixationPerAOI,
    computeFixationCountPerAOI
} from '../dist/fixations.js';

import {
    computeSaccades,
    computeScanpathMetrics,
    computeSpatialDistribution
} from '../dist/statistics.js';

const TEST_DIR = './data/test';

// ============================================================================
// UTILITIES
// ============================================================================

function loadCSV(filename) {
    const path = join(TEST_DIR, filename);
    const content = readFileSync(path, 'utf-8');
    const lines = content.trim().split('\n');
    const points = [];

    for (let i = 1; i < lines.length; i++) {
        const [time, x, y] = lines[i].split(',').map(Number);
        points.push({ t: time, x, y });
    }

    return points;
}

function loadAOIs(filename) {
    const path = join(TEST_DIR, filename);
    const content = readFileSync(path, 'utf-8');
    const definitions = JSON.parse(content);
    return Object.values(definitions);
}

function printSeparator(char = '=') {
    console.log(char.repeat(70));
}

function printMetric(name, value, unit = '') {
    const valueStr = typeof value === 'number' ? value.toFixed(2) : value;
    console.log(`  ${name.padEnd(35)} : ${valueStr}${unit}`);
}

// ============================================================================
// TEST 1: COMPREHENSIVE METRICS
// ============================================================================

function testAllMetrics() {
    console.log('\n');
    printSeparator('=');
    console.log('TEST 1: COMPREHENSIVE METRICS (test_all_metrics.csv)');
    printSeparator('=');

    const points = loadCSV('test_all_metrics.csv');
    console.log(`\nLoaded: ${points.length} points`);

    console.log('\n--- I-DT Detection (radius=30px, minDuration=80ms) ---');
    const fixationsIDT = computeFixationsIDT(points, 30, 80);
    console.log(`Fixations detected: ${fixationsIDT.length}`);
    fixationsIDT.forEach((f, i) => {
        const duration = f.endTime - f.startTime;
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(1)}, ${f.y.toFixed(1)}) - ${(duration * 1000).toFixed(1)}ms`);
    });

    console.log('\n--- Fixation Statistics ---');
    const fixStats = computeFixationStatistics(fixationsIDT);
    printMetric('Fixation count', fixStats.count);
    printMetric('TOTAL duration', fixStats.totalDuration, ' ms');
    printMetric('MEAN duration', fixStats.meanDuration, ' ms');
    printMetric('MEDIAN duration', fixStats.medianDuration, ' ms');
    printMetric('Std deviation', fixStats.stdDevDuration, ' ms');
    printMetric('MIN duration', fixStats.minDuration, ' ms');
    printMetric('MAX duration', fixStats.maxDuration, ' ms');

    console.log('\n--- Saccade Metrics ---');
    const saccades = computeSaccades(fixationsIDT);
    printMetric('Saccade count', saccades.length);
    if (saccades.length > 0) {
        saccades.forEach((s, i) => {
            console.log(`  Saccade ${i + 1}: distance=${s.distance.toFixed(2)}px, velocity=${s.velocity.toFixed(4)} px/ms`);
        });
        const meanDist = saccades.reduce((sum, s) => sum + s.distance, 0) / saccades.length;
        const meanVel = saccades.reduce((sum, s) => sum + s.velocity, 0) / saccades.length;
        printMetric('MEAN distance', meanDist, ' px');
        printMetric('MEAN velocity', meanVel, ' px/ms');
    }

    console.log('\n--- Scanpath Metrics ---');
    const scanpath = computeScanpathMetrics(fixationsIDT, saccades);
    printMetric('TOTAL scanpath length', scanpath.totalLength, ' px');
    printMetric('Convex hull area', scanpath.convexHullArea, ' px^2');
    printMetric('Mean saccade length', scanpath.meanSaccadeLength, ' px');
    printMetric('Mean saccade velocity', scanpath.meanSaccadeVelocity, ' px/ms');
    printMetric('Fixation/saccade ratio', scanpath.fixationToSaccadeRatio);

    console.log('\n--- Spatial Distribution ---');
    const spatial = computeSpatialDistribution(fixationsIDT);
    printMetric('Center of gravity X', spatial.centerOfGravity.x, ' px');
    printMetric('Center of gravity Y', spatial.centerOfGravity.y, ' px');
    printMetric('Spatial dispersion', spatial.dispersion, ' px');
    printMetric('Explored area', spatial.coverage, ' px^2');

    console.log('\n--- Time to First Fixation ---');
    const firstFix = computeFirstFixation(fixationsIDT, []);
    if (firstFix.fixation) {
        printMetric('TTFF (latency)', firstFix.latency * 1000, ' ms');
        printMetric('First fixation position', `(${firstFix.fixation.x.toFixed(1)}, ${firstFix.fixation.y.toFixed(1)})`);
    }

    console.log('\n--- I-VT Detection (velocityThreshold=0.03 px/ms) ---');
    const fixationsIVT = computeFixationsIVT(points, 0.03, 80);
    console.log(`Fixations detected: ${fixationsIVT.length}`);
    fixationsIVT.forEach((f, i) => {
        const duration = f.endTime - f.startTime;
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(1)}, ${f.y.toFixed(1)}) - ${(duration * 1000).toFixed(1)}ms`);
    });
}

// ============================================================================
// TEST 2: AOI - AREAS OF INTEREST
// ============================================================================

function testAOIMetrics() {
    console.log('\n');
    printSeparator('=');
    console.log('TEST 2: AOI METRICS (test_aoi_metrics.csv)');
    printSeparator('=');

    const points = loadCSV('test_aoi_metrics.csv');
    const aois = loadAOIs('test_aoi_definitions.json');

    console.log(`\nLoaded: ${points.length} points`);
    console.log(`AOIs loaded: ${aois.length}`);
    aois.forEach(aoi => {
        console.log(`  - ${aoi.id}`);
    });

    const fixations = computeFixationsIDT(points, 30, 80);
    console.log(`\nFixations detected: ${fixations.length}`);

    console.log('\n--- Time to First Fixation per AOI ---');
    const ttffPerAOI = computeTimeToFirstFixationPerAOI(fixations, aois);
    Object.entries(ttffPerAOI).forEach(([aoiId, ttff]) => {
        const value = ttff !== null ? `${(ttff * 1000).toFixed(2)} ms` : 'Never fixated';
        printMetric(aoiId, value);
    });

    console.log('\n--- Fixation Count per AOI ---');
    const countPerAOI = computeFixationCountPerAOI(fixations, aois);
    Object.entries(countPerAOI).forEach(([aoiId, count]) => {
        printMetric(aoiId, count, ' fixations');
    });

    console.log('\n--- First Fixation (global) ---');
    const firstFix = computeFirstFixation(fixations, aois);
    if (firstFix.fixation) {
        printMetric('Latency', firstFix.latency * 1000, ' ms');
        printMetric('Position', `(${firstFix.fixation.x.toFixed(1)}, ${firstFix.fixation.y.toFixed(1)})`);
        printMetric('AOI', firstFix.aoiId || 'Outside AOI');
    }

    console.log('\n--- Fixation Details ---');
    fixations.forEach((f, i) => {
        const duration = (f.endTime - f.startTime) * 1000;
        const inAOI = aois.find(aoi => {
            return pointInPolygon({ x: f.x, y: f.y }, aoi.vertices);
        });
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(0)}, ${f.y.toFixed(0)}) - ${duration.toFixed(1)}ms - ${inAOI ? inAOI.id : 'OUTSIDE AOI'}`);
    });
}

function pointInPolygon(point, vertices) {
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

// ============================================================================
// TEST 3: SIMPLE AND EXACT VALUES
// ============================================================================

function testSimpleExact() {
    console.log('\n');
    printSeparator('=');
    console.log('TEST 3: SIMPLE AND EXACT VALUES (test_simple_exact.csv)');
    printSeparator('=');

    const points = loadCSV('test_simple_exact.csv');
    console.log(`\nLoaded: ${points.length} points`);

    const fixations = computeFixationsIDT(points, 30, 50); // lower threshold for this test
    console.log(`\nFixations detected: ${fixations.length}`);

    fixations.forEach((f, i) => {
        const duration = (f.endTime - f.startTime) * 1000;
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(1)}, ${f.y.toFixed(1)}) - ${duration.toFixed(2)}ms`);
    });

    const fixStats = computeFixationStatistics(fixations);
    console.log('\n--- Statistics (expected exact values) ---');
    printMetric('MEAN duration', fixStats.meanDuration, ' ms (expected: 200.00)');
    printMetric('MEDIAN duration', fixStats.medianDuration, ' ms (expected: 200.00)');
    printMetric('TOTAL duration', fixStats.totalDuration, ' ms (expected: 600.00)');

    const saccades = computeSaccades(fixations);
    const scanpath = computeScanpathMetrics(fixations, saccades);
    console.log('\n--- Saccades (expected exact values) ---');
    printMetric('Total length', scanpath.totalLength, ' px (expected: 200.00)');
    printMetric('Mean length', scanpath.meanSaccadeLength, ' px (expected: 100.00)');
}

// ============================================================================
// TEST 4: EDGE CASES
// ============================================================================

function testEdgeCases() {
    console.log('\n');
    printSeparator('=');
    console.log('TEST 4: EDGE CASES (test_edge_cases.csv)');
    printSeparator('=');

    const points = loadCSV('test_edge_cases.csv');
    console.log(`\nLoaded: ${points.length} points`);

    const fixations = computeFixationsIDT(points, 30, 80);
    console.log(`\nFixations detected: ${fixations.length} (expected: 3)`);
    console.log('Note: The 60ms fixation should be ignored (< 80ms)');

    fixations.forEach((f, i) => {
        const duration = (f.endTime - f.startTime) * 1000;
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(1)}, ${f.y.toFixed(1)}) - ${duration.toFixed(1)}ms`);
    });
}

// ============================================================================
// EXECUTION
// ============================================================================

console.log('\n================================================================');
console.log('  METRICS TEST USING ACTUAL APPLICATION CODE');
console.log('================================================================');
console.log('\nThis script uses the ACTUAL functions from fixations.ts and');
console.log('statistics.ts to compute metrics on test CSV files.');

try {
    testAllMetrics();
    testAOIMetrics();
    testSimpleExact();
    testEdgeCases();

    console.log('\n');
    printSeparator('=');
    console.log('ALL TESTS COMPLETED');
    printSeparator('=');

} catch (error) {
    console.error('\nERROR while running tests:');
    console.error(error.message);
    console.error('\nMake sure you have compiled TypeScript with: npm run build or tsc');
    console.error('And generated the CSV files with: node scripts/generateTestCSV.mjs\n');
}
