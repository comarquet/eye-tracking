// Analyse détaillée des points dans la région de l'AOI
import { readFileSync } from 'fs';

function loadRawGazeData(filePath) {
    const text = readFileSync(filePath, 'utf-8');
    const lines = text.trim().split(/\r?\n/);
    const header = lines[0].split(',');

    const colX = header.indexOf('x');
    const colY = header.indexOf('y');
    const colT = header.indexOf('time');

    const points = [];

    for (let i = 1; i < lines.length; i++) {
        const row = lines[i].split(',');
        const x = parseFloat(row[colX]);
        const y = parseFloat(row[colY]);
        const t = parseFloat(row[colT]) * 1000;

        if (!isNaN(x) && !isNaN(y) && !isNaN(t)) {
            points.push({ x, y, t });
        }
    }

    return points;
}

const filePath = './data/i05june05_static_street_boston_p1010764_raw.csv';
const points = loadRawGazeData(filePath);

// AOI-1 limites
const AOI_X_MIN = 660, AOI_X_MAX = 810;
const AOI_Y_MIN = 350, AOI_Y_MAX = 460;

console.log('=== Analyse des points près de l\'AOI-1 ===\n');

// Trouver les points dans et autour de l'AOI
const pointsInAOI = points.filter(p =>
    p.x >= AOI_X_MIN && p.x <= AOI_X_MAX &&
    p.y >= AOI_Y_MIN && p.y <= AOI_Y_MAX
);

const pointsNearAOI = points.filter(p =>
    p.x >= AOI_X_MIN - 50 && p.x <= AOI_X_MAX + 50 &&
    p.y >= AOI_Y_MIN - 50 && p.y <= AOI_Y_MAX + 50
);

console.log(`Points dans AOI-1: ${pointsInAOI.length}`);
console.log(`Points près de AOI-1 (±50px): ${pointsNearAOI.length}\n`);

// Analyser la distribution temporelle
if (pointsInAOI.length > 0) {
    const times = pointsInAOI.map(p => p.t);
    const minTime = Math.min(...times);
    const maxTime = Math.max(...times);

    console.log(`Plage temporelle des points dans AOI-1:`);
    console.log(`  De ${minTime.toFixed(0)}ms à ${maxTime.toFixed(0)}ms`);
    console.log(`  Durée totale: ${(maxTime - minTime).toFixed(0)}ms\n`);

    // Analyser les points juste avant et après
    const beforePoints = points.filter(p => p.t < minTime && p.t >= minTime - 500);
    const afterPoints = points.filter(p => p.t > maxTime && p.t <= maxTime + 500);

    console.log(`Points 500ms avant l'entrée dans AOI-1:`);
    beforePoints.slice(-5).forEach(p => {
        console.log(`  t=${p.t.toFixed(0)}ms: (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
    });

    console.log(`\nPremiers points dans AOI-1:`);
    pointsInAOI.slice(0, 5).forEach(p => {
        console.log(`  t=${p.t.toFixed(0)}ms: (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
    });

    console.log(`\nDerniers points dans AOI-1:`);
    pointsInAOI.slice(-5).forEach(p => {
        console.log(`  t=${p.t.toFixed(0)}ms: (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
    });

    console.log(`\nPoints 500ms après la sortie de AOI-1:`);
    afterPoints.slice(0, 5).forEach(p => {
        console.log(`  t=${p.t.toFixed(0)}ms: (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
    });

    // Calculer la moyenne des points dans l'AOI
    const avgX = pointsInAOI.reduce((sum, p) => sum + p.x, 0) / pointsInAOI.length;
    const avgY = pointsInAOI.reduce((sum, p) => sum + p.y, 0) / pointsInAOI.length;

    console.log(`\nMoyenne des points dans AOI-1: (${avgX.toFixed(2)}, ${avgY.toFixed(2)})`);
}

// Afficher les statistiques de distribution y
console.log(`\n=== Distribution Y des points près de l'AOI ===`);
const yValues = pointsNearAOI.map(p => p.y).sort((a, b) => a - b);
console.log(`Min Y: ${Math.min(...yValues).toFixed(2)}`);
console.log(`Max Y: ${Math.max(...yValues).toFixed(2)}`);
console.log(`Médiane Y: ${yValues[Math.floor(yValues.length / 2)].toFixed(2)}`);

// Compter combien de points sont au-dessus, dans, et en-dessous de l'AOI (en Y)
const above = pointsNearAOI.filter(p => p.y < AOI_Y_MIN).length;
const inside = pointsNearAOI.filter(p => p.y >= AOI_Y_MIN && p.y <= AOI_Y_MAX).length;
const below = pointsNearAOI.filter(p => p.y > AOI_Y_MAX).length;

console.log(`\nPoints par rapport à AOI Y (${AOI_Y_MIN}-${AOI_Y_MAX}):`);
console.log(`  Au-dessus (y < ${AOI_Y_MIN}): ${above}`);
console.log(`  Dedans (${AOI_Y_MIN} <= y <= ${AOI_Y_MAX}): ${inside}`);
console.log(`  En-dessous (y > ${AOI_Y_MAX}): ${below}`);
