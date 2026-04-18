import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

// ============================================================================
// TEST CSV FILE GENERATOR
// Generates CSV files with SIMPLE and ROUND data values
// for easy manual verification of metrics.
// ============================================================================

const OUTPUT_DIR = './data/test';

try {
    mkdirSync(OUTPUT_DIR, { recursive: true });
} catch (err) {
    // Directory already exists
}

// ============================================================================
// UTILITIES
// ============================================================================

function generateRawCSV(points) {
    let csv = 'time,x,y\n';
    points.forEach(p => {
        csv += `${p.t.toFixed(6)},${p.x.toFixed(6)},${p.y.toFixed(6)}\n`;
    });
    return csv;
}

// ============================================================================
// TEST 1: COMPREHENSIVE METRICS
// ============================================================================

function generateCompleteMetricsTest() {
    console.log('\n=== TEST 1: COMPREHENSIVE METRICS ===');
    console.log('5 fixations forming a square to test all metrics');

    const points = [];
    const dt = 1 / 240; // 240 Hz

    const fixations = [
        { x: 100, y: 100, duration: 120 }, // Top-left corner
        { x: 300, y: 100, duration: 200 }, // Top-right corner
        { x: 300, y: 300, duration: 150 }, // Bottom-right corner
        { x: 100, y: 300, duration: 250 }, // Bottom-left corner
        { x: 200, y: 200, duration: 180 }  // Center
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

        // Saccade to next fixation (12ms)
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

    console.log('  File generated: test_all_metrics.csv');
    console.log('  ' + points.length + ' points');
    console.log('\n  Configured fixations:');
    fixations.forEach((f, i) => {
        console.log(`    ${i + 1}. Position (${f.x}, ${f.y}) - Duration: ${f.duration}ms`);
    });
    console.log('\n  Test with I-DT (radius=30px, minDuration=80ms)');
}

// ============================================================================
// TEST 2: AOI - AREAS OF INTEREST
// ============================================================================

function generateAOITest() {
    console.log('\n=== TEST 2: AOI - AREAS OF INTEREST ===');
    console.log('Fixations distributed across different AOIs');

    const points = [];
    const dt = 1 / 240;

    const fixations = [
        { x: 150, y: 150, duration: 200, zone: 'TOP_LEFT' },
        { x: 450, y: 150, duration: 150, zone: 'TOP_RIGHT' },
        { x: 300, y: 300, duration: 100, zone: 'CENTER' },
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

    console.log('  File generated: test_aoi_metrics.csv');
    console.log('  File generated: test_aoi_definitions.json');
    console.log('  ' + points.length + ' points');
    console.log('\n  Configured fixations:');
    fixations.forEach((f, i) => {
        console.log(`    ${i + 1}. (${f.x}, ${f.y}) - ${f.duration}ms - Zone: ${f.zone}`);
    });
    console.log('\n  Defined AOIs:');
    console.log('    - TOP_LEFT: Rectangle (50,50) to (250,250)');
    console.log('    - TOP_RIGHT: Rectangle (350,50) to (550,250)');
    console.log('    - BOTTOM: Rectangle (150,350) to (450,550)');
}

// ============================================================================
// TEST 3: SIMPLE AND EXACT VALUES
// ============================================================================

function generateSimpleTest() {
    console.log('\n=== TEST 3: SIMPLE VALUES ===');
    console.log('3 fixations with perfectly round values');

    const points = [];
    const dt = 1 / 1000; // 1000 Hz for exact durations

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

        // Instantaneous saccade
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

    console.log('  File generated: test_simple_exact.csv');
    console.log('  ' + points.length + ' points');
    console.log('\n  Expected values (manual computation):');
    console.log('    - 3 fixations: (100,100), (200,100), (300,100)');
    console.log('    - Durations: 100ms, 200ms, 300ms');
    console.log('    - MEAN duration: 200ms');
    console.log('    - MEDIAN duration: 200ms');
    console.log('    - TOTAL duration: 600ms');
    console.log('    - 2 saccades of 100px each');
    console.log('    - MEAN saccade distance: 100px');
    console.log('    - TOTAL scanpath length: 200px');
}

// ============================================================================
// TEST 4: EDGE CASES
// ============================================================================

function generateEdgeCasesTest() {
    console.log('\n=== TEST 4: EDGE CASES ===');
    console.log('Very short fixations and boundary situations');

    const points = [];
    const dt = 1 / 240;
    let timeOffset = 0;

    // Normal fixation (100ms)
    for (let i = 0; i < 24; i++) {
        points.push({ t: timeOffset + i * dt, x: 100, y: 100 });
    }
    timeOffset += 24 * dt;

    // Saccade
    for (let i = 0; i < 2; i++) {
        points.push({ t: timeOffset + i * dt, x: 100 + i * 50, y: 100 });
    }
    timeOffset += 2 * dt;

    // VERY SHORT fixation (60ms - below 80ms threshold)
    for (let i = 0; i < 14; i++) {
        points.push({ t: timeOffset + i * dt, x: 200, y: 100 });
    }
    timeOffset += 14 * dt;

    // Saccade
    for (let i = 0; i < 2; i++) {
        points.push({ t: timeOffset + i * dt, x: 200 + i * 50, y: 100 });
    }
    timeOffset += 2 * dt;

    // Normal fixation (100ms)
    for (let i = 0; i < 24; i++) {
        points.push({ t: timeOffset + i * dt, x: 300, y: 100 });
    }
    timeOffset += 24 * dt;

    // Large temporal gap (100ms without data)
    timeOffset += 0.1;

    // Final fixation (100ms)
    for (let i = 0; i < 24; i++) {
        points.push({ t: timeOffset + i * dt, x: 400, y: 100 });
    }

    const csv = generateRawCSV(points);
    writeFileSync(join(OUTPUT_DIR, 'test_edge_cases.csv'), csv);

    console.log('  File generated: test_edge_cases.csv');
    console.log('  ' + points.length + ' points');
    console.log('\n  Scenario:');
    console.log('    - Fixation 1: 100ms (detected)');
    console.log('    - Fixation 2: 60ms (IGNORED because < 80ms)');
    console.log('    - Fixation 3: 100ms (detected)');
    console.log('    - 100ms gap');
    console.log('    - Fixation 4: 100ms (detected)');
    console.log('\n  Expected: 3 fixations detected with I-DT (minDuration=80ms)');
}

// ============================================================================
// EXECUTION
// ============================================================================

console.log('\n========================================================');
console.log('  TEST CSV GENERATOR');
console.log('  Simple data for manual tests');
console.log('========================================================');

generateCompleteMetricsTest();
generateAOITest();
generateSimpleTest();
generateEdgeCasesTest();

console.log('\n========================================================');
console.log('  GENERATION COMPLETE');
console.log('========================================================');
console.log('\nOutput directory: ' + OUTPUT_DIR);
console.log('\nFiles created:');
console.log('  1. test_all_metrics.csv - Comprehensive metrics test');
console.log('  2. test_aoi_metrics.csv - AOI test');
console.log('  3. test_aoi_definitions.json - AOI definitions');
console.log('  4. test_simple_exact.csv - Simple and exact values');
console.log('  5. test_edge_cases.csv - Edge cases');
