// tests/central-warnings.test.js
// Los avisos de "hoja vacía" son lo único que ve el docente cuando sube las
// planillas del período equivocado. Tienen que decir el número real.
const test = require('node:test');
const assert = require('node:assert/strict');

const { buildTermWarnings } = require('../src/lib/central_warnings');

function reporte({ notas, planillasCon = 14, total = 14 }) {
    return {
        totalNotasCargadas: Object.values(notas).reduce((a, b) => a + b, 0),
        notasPorTermino: notas,
        planillasConNotas: total,
        planillasConNotasPorTermino: planillasCon === 'todas'
            ? { '1c': total, '2c': total, final: total, definitiva: total }
            : { '1c': total, '2c': planillasCon, final: planillasCon, definitiva: planillasCon }
    };
}

test('avisa cuando una hoja quedó sin ninguna nota', () => {
    const avisos = buildTermWarnings(['1c', '2c'], reporte({
        notas: { '1c': 432, '2c': 0 }
    }));

    assert.equal(avisos.length, 1);
    assert.equal(avisos[0].tipo, 'HOJA_SIN_NOTAS');
    assert.match(avisos[0].mensaje, /2º Cuatrimestre/);
    assert.match(avisos[0].mensaje, /período/);
});

test('avisa cuando solo una minoría de planillas trae notas de esa hoja', () => {
    const avisos = buildTermWarnings(['1c', '2c'], reporte({
        notas: { '1c': 432, '2c': 12 },
        planillasCon: 2
    }));

    assert.equal(avisos.length, 1);
    assert.equal(avisos[0].tipo, 'TERMINO_CASI_SIN_NOTAS');
    assert.match(avisos[0].mensaje, /2º Cuatrimestre/);
    assert.match(avisos[0].mensaje, /2 de 14/);
});

test('no avisa nada cuando todas las planillas traen notas de la hoja', () => {
    const avisos = buildTermWarnings(['1c', '2c'], reporte({
        notas: { '1c': 432, '2c': 420 },
        planillasCon: 'todas'
    }));

    assert.deepEqual(avisos, []);
});

test('no repite los avisos por hoja cuando no se volcó ninguna nota', () => {
    const avisos = buildTermWarnings(['1c', '2c'], reporte({
        notas: { '1c': 0, '2c': 0 },
        planillasCon: 0
    }));

    assert.deepEqual(avisos, []);
});
