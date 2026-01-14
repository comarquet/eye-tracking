import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

// ============================================================================
// GÉNÉRATEUR DE FICHIERS CSV DE TEST
// Ce script génère des fichiers CSV avec des données SIMPLES et RONDES
// pour faciliter la vérification manuelle des métriques
// ============================================================================

const OUTPUT_DIR = './data/test';

// Créer le dossier de sortie
try {
    mkdirSync(OUTPUT_DIR, { recursive: true });
} catch (err) {
    // Le dossier existe déjà
}

// ============================================================================
// UTILITAIRES
// ============================================================================

function generateRawCSV(points) {
    let csv = 'time,x,y\n';
    points.forEach(p => {
        csv += `${p.t.toFixed(6)},${p.x.toFixed(6)},${p.y.toFixed(6)}\n`;
    });
    return csv;
}

// ============================================================================
// TEST 1 : MÉTRIQUES COMPLÈTES
// ============================================================================

function generateCompleteMetricsTest() {
    console.log('\n=== TEST 1 : MÉTRIQUES COMPLÈTES ===');
    console.log('5 fixations formant un carré pour tester toutes les métriques');

    const points = [];
    const dt = 1 / 240; // 240 Hz

    // 5 fixations avec durées variées formant un carré
    const fixations = [
        { x: 100, y: 100, duration: 120 }, // Coin haut-gauche
        { x: 300, y: 100, duration: 200 }, // Coin haut-droit
        { x: 300, y: 300, duration: 150 }, // Coin bas-droit
        { x: 100, y: 300, duration: 250 }, // Coin bas-gauche
        { x: 200, y: 200, duration: 180 }  // Centre
    ];

    let timeOffset = 0;

    fixations.forEach((fix, idx) => {
        const nSamples = Math.floor(fix.duration / 1000 * 240);

        // Points de la fixation
        for (let i = 0; i < nSamples; i++) {
            points.push({
                t: timeOffset + i * dt,
                x: fix.x,
                y: fix.y
            });
        }

        timeOffset += nSamples * dt;

        // Saccade vers la prochaine fixation (12ms)
        if (idx < fixations.length - 1) {
            const nSaccadeSamples = 3;
            for (let i = 0; i < nSaccadeSamples; i++) {
                const progress = (i + 1) / nSaccadeSamples;
                const nextFix = fixations[idx + 1];
                points.push({
                    t: timeOffset + i * dt,
                    x: fix.x + progress * (nextFix.x - fix.x),
                    y: fix.y + progress * (nextFix.y - fix.y)
                });
            }
            timeOffset += nSaccadeSamples * dt;
        }
    });

    const csv = generateRawCSV(points);
    writeFileSync(join(OUTPUT_DIR, 'test_all_metrics.csv'), csv);

    console.log('✓ Fichier généré : test_all_metrics.csv');
    console.log('  ' + points.length + ' points');
    console.log('\n  Fixations configurées :');
    fixations.forEach((f, i) => {
        console.log(`    ${i + 1}. Position (${f.x}, ${f.y}) - Durée: ${f.duration}ms`);
    });
    console.log('\n  À tester avec I-DT (radius=30px, minDuration=80ms)');
}

// ============================================================================
// TEST 2 : AOI - ZONES D'INTÉRÊT
// ============================================================================

function generateAOITest() {
    console.log('\n=== TEST 2 : AOI - ZONES D\'INTÉRÊT ===');
    console.log('Fixations réparties dans différentes AOIs');

    const points = [];
    const dt = 1 / 240;

    // Fixations ciblant des zones spécifiques
    const fixations = [
        { x: 150, y: 150, duration: 200, zone: 'TOP_LEFT' },
        { x: 450, y: 150, duration: 150, zone: 'TOP_RIGHT' },
        { x: 300, y: 300, duration: 100, zone: 'CENTRE' },
        { x: 150, y: 150, duration: 180, zone: 'TOP_LEFT' },
        { x: 300, y: 450, duration: 220, zone: 'BOTTOM' },
        { x: 450, y: 150, duration: 130, zone: 'TOP_RIGHT' },
        { x: 300, y: 450, duration: 160, zone: 'BOTTOM' }
    ];

    let timeOffset = 0;

    fixations.forEach((fix, idx) => {
        const nSamples = Math.floor(fix.duration / 1000 * 240);

        for (let i = 0; i < nSamples; i++) {
            points.push({
                t: timeOffset + i * dt,
                x: fix.x,
                y: fix.y
            });
        }

        timeOffset += nSamples * dt;

        if (idx < fixations.length - 1) {
            const nSaccadeSamples = 3;
            for (let i = 0; i < nSaccadeSamples; i++) {
                const progress = (i + 1) / nSaccadeSamples;
                const nextFix = fixations[idx + 1];
                points.push({
                    t: timeOffset + i * dt,
                    x: fix.x + progress * (nextFix.x - fix.x),
                    y: fix.y + progress * (nextFix.y - fix.y)
                });
            }
            timeOffset += nSaccadeSamples * dt;
        }
    });

    const csv = generateRawCSV(points);
    writeFileSync(join(OUTPUT_DIR, 'test_aoi_metrics.csv'), csv);

    // Définition des AOIs (polygones carrés)
    const aoiDefinitions = {
        'TOP_LEFT': {
            id: 'TOP_LEFT',
            vertices: [
                { x: 50, y: 50 },
                { x: 250, y: 50 },
                { x: 250, y: 250 },
                { x: 50, y: 250 }
            ]
        },
        'TOP_RIGHT': {
            id: 'TOP_RIGHT',
            vertices: [
                { x: 350, y: 50 },
                { x: 550, y: 50 },
                { x: 550, y: 250 },
                { x: 350, y: 250 }
            ]
        },
        'BOTTOM': {
            id: 'BOTTOM',
            vertices: [
                { x: 150, y: 350 },
                { x: 450, y: 350 },
                { x: 450, y: 550 },
                { x: 150, y: 550 }
            ]
        }
    };

    writeFileSync(
        join(OUTPUT_DIR, 'test_aoi_definitions.json'),
        JSON.stringify(aoiDefinitions, null, 2)
    );

    console.log('✓ Fichier généré : test_aoi_metrics.csv');
    console.log('✓ Fichier généré : test_aoi_definitions.json');
    console.log('  ' + points.length + ' points');
    console.log('\n  Fixations configurées :');
    fixations.forEach((f, i) => {
        console.log(`    ${i + 1}. (${f.x}, ${f.y}) - ${f.duration}ms - Zone: ${f.zone}`);
    });
    console.log('\n  AOIs définies :');
    console.log('    - TOP_LEFT : Rectangle (50,50) à (250,250)');
    console.log('    - TOP_RIGHT : Rectangle (350,50) à (550,250)');
    console.log('    - BOTTOM : Rectangle (150,350) à (450,550)');
}

// ============================================================================
// TEST 3 : VALEURS SIMPLES ET EXACTES
// ============================================================================

function generateSimpleTest() {
    console.log('\n=== TEST 3 : VALEURS SIMPLES ===');
    console.log('3 fixations avec des valeurs parfaitement rondes');

    const points = [];
    const dt = 1 / 1000; // 1000 Hz pour des durées exactes

    // 3 fixations alignées horizontalement
    const fixations = [
        { x: 100, y: 100, duration: 100 }, // 100ms
        { x: 200, y: 100, duration: 200 }, // 200ms
        { x: 300, y: 100, duration: 300 }  // 300ms
    ];

    let timeOffset = 0;

    fixations.forEach((fix, idx) => {
        const nSamples = fix.duration;

        for (let i = 0; i < nSamples; i++) {
            points.push({
                t: timeOffset + i * dt,
                x: fix.x,
                y: fix.y
            });
        }

        timeOffset += nSamples * dt;

        // Saccade instantanée
        if (idx < fixations.length - 1) {
            const nextFix = fixations[idx + 1];
            points.push({
                t: timeOffset,
                x: nextFix.x,
                y: nextFix.y
            });
            timeOffset += dt;
        }
    });

    const csv = generateRawCSV(points);
    writeFileSync(join(OUTPUT_DIR, 'test_simple_exact.csv'), csv);

    console.log('✓ Fichier généré : test_simple_exact.csv');
    console.log('  ' + points.length + ' points');
    console.log('\n  Valeurs attendues (calcul manuel) :');
    console.log('    - 3 fixations : (100,100), (200,100), (300,100)');
    console.log('    - Durées : 100ms, 200ms, 300ms');
    console.log('    - Durée MOYENNE : 200ms');
    console.log('    - Durée MÉDIANE : 200ms');
    console.log('    - Durée TOTALE : 600ms');
    console.log('    - 2 saccades de 100px chacune');
    console.log('    - Distance MOYENNE saccades : 100px');
    console.log('    - Longueur TOTALE scanpath : 200px');
}

// ============================================================================
// TEST 4 : CAS LIMITES
// ============================================================================

function generateEdgeCasesTest() {
    console.log('\n=== TEST 4 : CAS LIMITES ===');
    console.log('Fixations très courtes et situations limites');

    const points = [];
    const dt = 1 / 240;
    let timeOffset = 0;

    // Fixation normale (100ms)
    for (let i = 0; i < 24; i++) {
        points.push({ t: timeOffset + i * dt, x: 100, y: 100 });
    }
    timeOffset += 24 * dt;

    // Saccade
    for (let i = 0; i < 2; i++) {
        points.push({ t: timeOffset + i * dt, x: 100 + i * 50, y: 100 });
    }
    timeOffset += 2 * dt;

    // Fixation TRÈS COURTE (60ms - sous le seuil de 80ms)
    for (let i = 0; i < 14; i++) {
        points.push({ t: timeOffset + i * dt, x: 200, y: 100 });
    }
    timeOffset += 14 * dt;

    // Saccade
    for (let i = 0; i < 2; i++) {
        points.push({ t: timeOffset + i * dt, x: 200 + i * 50, y: 100 });
    }
    timeOffset += 2 * dt;

    // Fixation normale (100ms)
    for (let i = 0; i < 24; i++) {
        points.push({ t: timeOffset + i * dt, x: 300, y: 100 });
    }
    timeOffset += 24 * dt;

    // Grand gap temporel (100ms sans données)
    timeOffset += 0.1;

    // Fixation finale (100ms)
    for (let i = 0; i < 24; i++) {
        points.push({ t: timeOffset + i * dt, x: 400, y: 100 });
    }

    const csv = generateRawCSV(points);
    writeFileSync(join(OUTPUT_DIR, 'test_edge_cases.csv'), csv);

    console.log('✓ Fichier généré : test_edge_cases.csv');
    console.log('  ' + points.length + ' points');
    console.log('\n  Scénario :');
    console.log('    - Fixation 1 : 100ms (détectée)');
    console.log('    - Fixation 2 : 60ms (IGNORÉE car < 80ms)');
    console.log('    - Fixation 3 : 100ms (détectée)');
    console.log('    - Gap de 100ms');
    console.log('    - Fixation 4 : 100ms (détectée)');
    console.log('\n  Attendu : 3 fixations détectées avec I-DT (minDuration=80ms)');
}

// ============================================================================
// EXÉCUTION
// ============================================================================

console.log('\n╔════════════════════════════════════════════════════════════╗');
console.log('║  GÉNÉRATEUR DE CSV DE TEST                                 ║');
console.log('║  Données simples pour tests manuels                        ║');
console.log('╚════════════════════════════════════════════════════════════╝');

generateCompleteMetricsTest();
generateAOITest();
generateSimpleTest();
generateEdgeCasesTest();

console.log('\n╔════════════════════════════════════════════════════════════╗');
console.log('║  ✓ GÉNÉRATION TERMINÉE                                     ║');
console.log('╚════════════════════════════════════════════════════════════╝');
console.log('\n📁 Dossier : ' + OUTPUT_DIR);
console.log('\n📝 Fichiers créés :');
console.log('  1. test_all_metrics.csv - Test complet des métriques');
console.log('  2. test_aoi_metrics.csv - Test des AOIs');
console.log('  3. test_aoi_definitions.json - Définitions des AOIs');
console.log('  4. test_simple_exact.csv - Valeurs simples et exactes');
console.log('  5. test_edge_cases.csv - Cas limites');
