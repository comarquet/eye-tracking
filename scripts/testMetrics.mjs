import { readFileSync } from 'fs';
import { join } from 'path';

// ============================================================================
// SCRIPT DE TEST DES MÉTRIQUES
// Ce script importe et utilise le CODE RÉEL de l'application pour
// calculer les métriques sur les fichiers CSV de test
// ============================================================================

// Import des fonctions de l'application (compilées)
// NOTE: Vous devez compiler le TypeScript d'abord avec: tsc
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
// UTILITAIRES
// ============================================================================

function loadCSV(filename) {
    const path = join(TEST_DIR, filename);
    const content = readFileSync(path, 'utf-8');
    const lines = content.trim().split('\n');
    const points = [];

    // Skip header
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
// TEST 1 : MÉTRIQUES COMPLÈTES
// ============================================================================

function testAllMetrics() {
    console.log('\n');
    printSeparator('=');
    console.log('TEST 1 : MÉTRIQUES COMPLÈTES (test_all_metrics.csv)');
    printSeparator('=');

    const points = loadCSV('test_all_metrics.csv');
    console.log(`\nChargé : ${points.length} points`);

    // Détection des fixations avec I-DT
    console.log('\n--- Détection I-DT (radius=30px, minDuration=80ms) ---');
    const fixationsIDT = computeFixationsIDT(points, 30, 80);
    console.log(`Fixations détectées : ${fixationsIDT.length}`);
    fixationsIDT.forEach((f, i) => {
        const duration = f.endTime - f.startTime;
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(1)}, ${f.y.toFixed(1)}) - ${(duration * 1000).toFixed(1)}ms`);
    });

    // Statistiques des fixations
    console.log('\n--- Statistiques des fixations ---');
    const fixStats = computeFixationStatistics(fixationsIDT);
    printMetric('Nombre de fixations', fixStats.count);
    printMetric('Durée TOTALE', fixStats.totalDuration, ' ms');
    printMetric('Durée MOYENNE', fixStats.meanDuration, ' ms');
    printMetric('Durée MÉDIANE', fixStats.medianDuration, ' ms');
    printMetric('Écart-type', fixStats.stdDevDuration, ' ms');
    printMetric('Durée MIN', fixStats.minDuration, ' ms');
    printMetric('Durée MAX', fixStats.maxDuration, ' ms');

    // Saccades
    console.log('\n--- Métriques des saccades ---');
    const saccades = computeSaccades(fixationsIDT);
    printMetric('Nombre de saccades', saccades.length);
    if (saccades.length > 0) {
        saccades.forEach((s, i) => {
            console.log(`  Saccade ${i + 1}: distance=${s.distance.toFixed(2)}px, vitesse=${s.velocity.toFixed(4)} px/ms`);
        });
        const meanDist = saccades.reduce((sum, s) => sum + s.distance, 0) / saccades.length;
        const meanVel = saccades.reduce((sum, s) => sum + s.velocity, 0) / saccades.length;
        printMetric('Distance MOYENNE', meanDist, ' px');
        printMetric('Vitesse MOYENNE', meanVel, ' px/ms');
    }

    // Métriques du scanpath
    console.log('\n--- Métriques du scanpath ---');
    const scanpath = computeScanpathMetrics(fixationsIDT, saccades);
    printMetric('Longueur TOTALE du scanpath', scanpath.totalLength, ' px');
    printMetric('Aire convex hull', scanpath.convexHullArea, ' px²');
    printMetric('Longueur moyenne saccades', scanpath.meanSaccadeLength, ' px');
    printMetric('Vitesse moyenne saccades', scanpath.meanSaccadeVelocity, ' px/ms');
    printMetric('Ratio fixation/saccade', scanpath.fixationToSaccadeRatio);

    // Distribution spatiale
    console.log('\n--- Distribution spatiale ---');
    const spatial = computeSpatialDistribution(fixationsIDT);
    printMetric('Centre de gravité X', spatial.centerOfGravity.x, ' px');
    printMetric('Centre de gravité Y', spatial.centerOfGravity.y, ' px');
    printMetric('Dispersion spatiale', spatial.dispersion, ' px');
    printMetric('Surface explorée', spatial.coverage, ' px²');

    // Première fixation
    console.log('\n--- Temps de première fixation ---');
    const firstFix = computeFirstFixation(fixationsIDT, []);
    if (firstFix.fixation) {
        printMetric('TTFF (latence)', firstFix.latency * 1000, ' ms');
        printMetric('Position première fixation', `(${firstFix.fixation.x.toFixed(1)}, ${firstFix.fixation.y.toFixed(1)})`);
    }

    // Test aussi avec I-VT
    console.log('\n--- Détection I-VT (velocityThreshold=0.03 px/ms) ---');
    const fixationsIVT = computeFixationsIVT(points, 0.03, 80);
    console.log(`Fixations détectées : ${fixationsIVT.length}`);
    fixationsIVT.forEach((f, i) => {
        const duration = f.endTime - f.startTime;
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(1)}, ${f.y.toFixed(1)}) - ${(duration * 1000).toFixed(1)}ms`);
    });
}

// ============================================================================
// TEST 2 : AOI - ZONES D'INTÉRÊT
// ============================================================================

function testAOIMetrics() {
    console.log('\n');
    printSeparator('=');
    console.log('TEST 2 : MÉTRIQUES AOI (test_aoi_metrics.csv)');
    printSeparator('=');

    const points = loadCSV('test_aoi_metrics.csv');
    const aois = loadAOIs('test_aoi_definitions.json');

    console.log(`\nChargé : ${points.length} points`);
    console.log(`AOIs chargées : ${aois.length}`);
    aois.forEach(aoi => {
        console.log(`  - ${aoi.id}`);
    });

    // Détection des fixations
    const fixations = computeFixationsIDT(points, 30, 80);
    console.log(`\nFixations détectées : ${fixations.length}`);

    // TTFF par AOI
    console.log('\n--- Temps de première fixation par AOI ---');
    const ttffPerAOI = computeTimeToFirstFixationPerAOI(fixations, aois);
    Object.entries(ttffPerAOI).forEach(([aoiId, ttff]) => {
        const value = ttff !== null ? `${(ttff * 1000).toFixed(2)} ms` : 'Jamais fixé';
        printMetric(aoiId, value);
    });

    // Nombre de fixations par AOI
    console.log('\n--- Nombre de fixations par AOI ---');
    const countPerAOI = computeFixationCountPerAOI(fixations, aois);
    Object.entries(countPerAOI).forEach(([aoiId, count]) => {
        printMetric(aoiId, count, ' fixations');
    });

    // Première fixation globale
    console.log('\n--- Première fixation globale ---');
    const firstFix = computeFirstFixation(fixations, aois);
    if (firstFix.fixation) {
        printMetric('Latence', firstFix.latency * 1000, ' ms');
        printMetric('Position', `(${firstFix.fixation.x.toFixed(1)}, ${firstFix.fixation.y.toFixed(1)})`);
        printMetric('AOI', firstFix.aoiId || 'Hors AOI');
    }

    // Détail de chaque fixation
    console.log('\n--- Détail des fixations ---');
    fixations.forEach((f, i) => {
        const duration = (f.endTime - f.startTime) * 1000;
        const inAOI = aois.find(aoi => {
            // Check if fixation is in AOI (point in polygon)
            return pointInPolygon({ x: f.x, y: f.y }, aoi.vertices);
        });
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(0)}, ${f.y.toFixed(0)}) - ${duration.toFixed(1)}ms - ${inAOI ? inAOI.id : 'HORS AOI'}`);
    });
}

// Point in polygon helper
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
// TEST 3 : VALEURS SIMPLES ET EXACTES
// ============================================================================

function testSimpleExact() {
    console.log('\n');
    printSeparator('=');
    console.log('TEST 3 : VALEURS SIMPLES ET EXACTES (test_simple_exact.csv)');
    printSeparator('=');

    const points = loadCSV('test_simple_exact.csv');
    console.log(`\nChargé : ${points.length} points`);

    const fixations = computeFixationsIDT(points, 30, 50); // seuil plus bas pour ce test
    console.log(`\nFixations détectées : ${fixations.length}`);

    fixations.forEach((f, i) => {
        const duration = (f.endTime - f.startTime) * 1000;
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(1)}, ${f.y.toFixed(1)}) - ${duration.toFixed(2)}ms`);
    });

    const fixStats = computeFixationStatistics(fixations);
    console.log('\n--- Statistiques (valeurs exactes attendues) ---');
    printMetric('Durée MOYENNE', fixStats.meanDuration, ' ms (attendu: 200.00)');
    printMetric('Durée MÉDIANE', fixStats.medianDuration, ' ms (attendu: 200.00)');
    printMetric('Durée TOTALE', fixStats.totalDuration, ' ms (attendu: 600.00)');

    const saccades = computeSaccades(fixations);
    const scanpath = computeScanpathMetrics(fixations, saccades);
    console.log('\n--- Saccades (valeurs exactes attendues) ---');
    printMetric('Longueur totale', scanpath.totalLength, ' px (attendu: 200.00)');
    printMetric('Longueur moyenne', scanpath.meanSaccadeLength, ' px (attendu: 100.00)');
}

// ============================================================================
// TEST 4 : CAS LIMITES
// ============================================================================

function testEdgeCases() {
    console.log('\n');
    printSeparator('=');
    console.log('TEST 4 : CAS LIMITES (test_edge_cases.csv)');
    printSeparator('=');

    const points = loadCSV('test_edge_cases.csv');
    console.log(`\nChargé : ${points.length} points`);

    const fixations = computeFixationsIDT(points, 30, 80);
    console.log(`\nFixations détectées : ${fixations.length} (attendu: 3)`);
    console.log('Note: La fixation de 60ms devrait être ignorée (< 80ms)');

    fixations.forEach((f, i) => {
        const duration = (f.endTime - f.startTime) * 1000;
        console.log(`  Fix ${i + 1}: (${f.x.toFixed(1)}, ${f.y.toFixed(1)}) - ${duration.toFixed(1)}ms`);
    });
}

// ============================================================================
// EXÉCUTION
// ============================================================================

console.log('\n╔════════════════════════════════════════════════════════════════╗');
console.log('║  TEST DES MÉTRIQUES AVEC LE CODE RÉEL DE L\'APPLICATION         ║');
console.log('╚════════════════════════════════════════════════════════════════╝');
console.log('\nCe script utilise les fonctions RÉELLES de fixations.ts et');
console.log('statistics.ts pour calculer les métriques sur les CSV de test.');

try {
    testAllMetrics();
    testAOIMetrics();
    testSimpleExact();
    testEdgeCases();

    console.log('\n');
    printSeparator('=');
    console.log('✓ TOUS LES TESTS TERMINÉS');
    printSeparator('=');

} catch (error) {
    console.error('\n❌ ERREUR lors de l\'exécution des tests:');
    console.error(error.message);
    console.error('\n💡 Assurez-vous d\'avoir compilé le TypeScript avec: npm run build ou tsc');
    console.error('💡 Et d\'avoir généré les fichiers CSV avec: node scripts/generateTestCSV.mjs\n');
}
