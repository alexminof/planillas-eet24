// tests/run-log.test.js
// Bitácora de la última ejecución: el diagnóstico no puede depender de lo que
// el docente alcanza a leer en la ventana negra.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { buildRunLog, writeRunLog, RUN_LOG_NAME } = require('../src/lib/run_log');

function makeScratchDir() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'planillas-log-'));
}

test('buildRunLog incluye el tipo, las hojas pedidas y el conteo por hoja', () => {
    const texto = buildRunLog({
        tipo: 'CENTRALIZADORA',
        fecha: new Date('2026-11-18T15:51:56.000Z'),
        terms: ['1c', '2c', 'final', 'definitiva'],
        report: {
            totalNotasCargadas: 1949,
            notasPorTermino: { '1c': 506, '2c': 486, 'final': 481, 'definitiva': 476 },
            planillasResultados: [],
            advertencias: []
        },
        saved: { savedFileName: 'Centralizadora_COMPLETADA.xlsx', renamed: false },
        extra: { receivedPlanillas: 16, carpetaSalida: 'C:\\salida' }
    });

    assert.match(texto, /Tipo: CENTRALIZADORA/);
    assert.match(texto, /Hojas pedidas: 1c, 2c, final, definitiva/);
    assert.match(texto, /1c=506/);
    assert.match(texto, /Planillas recibidas por el servidor: 16/);
    assert.match(texto, /Centralizadora_COMPLETADA\.xlsx/);
});

test('buildRunLog deja constancia cuando no se volcó ninguna nota', () => {
    const texto = buildRunLog({
        tipo: 'CENTRALIZADORA',
        terms: ['1c', '2c'],
        report: {
            totalNotasCargadas: 0,
            notasPorTermino: { '1c': 0, '2c': 0 },
            planillasResultados: [{ fileName: 'materia.xlsx', detectedSubject: 'LENGUA II', matchedCol: null, status: 'NO_MATCH' }],
            advertencias: [{ tipo: 'SIN_NOTAS', mensaje: 'No se volcó ninguna nota.' }]
        },
        saved: { savedFileName: 'x_COMPLETADA.xlsx', renamed: false },
        extra: { receivedPlanillas: 1 }
    });

    assert.match(texto, /Notas volcadas: 0/);
    assert.match(texto, /materia\.xlsx/);
    assert.match(texto, /LENGUA II/);
    assert.match(texto, /\[SIN_NOTAS\]/);
});

test('buildRunLog avisa cuando el archivo se guardó con otro nombre', () => {
    const texto = buildRunLog({
        tipo: 'CENTRALIZADORA',
        terms: ['1c'],
        report: { totalNotasCargadas: 5, notasPorTermino: { '1c': 5 }, planillasResultados: [], advertencias: [] },
        saved: { savedFileName: 'x (2).xlsx', renamed: true }
    });

    assert.match(texto, /guardó con nombre numerado/);
});

test('writeRunLog crea el archivo en la carpeta indicada', () => {
    const dir = makeScratchDir();
    const res = writeRunLog(dir, 'linea uno\nlinea dos');

    assert.equal(res.written, true);
    const contenido = fs.readFileSync(path.join(dir, RUN_LOG_NAME), 'utf8');
    assert.match(contenido, /linea uno/);
    assert.match(contenido, /linea dos/);
});

test('writeRunLog crea la carpeta si todavía no existe', () => {
    const dir = path.join(makeScratchDir(), 'nueva');
    const res = writeRunLog(dir, 'texto');

    assert.equal(res.written, true);
    assert.equal(fs.existsSync(path.join(dir, RUN_LOG_NAME)), true);
});

test('writeRunLog no lanza cuando no puede escribir', () => {
    const base = makeScratchDir();
    // Un archivo con el nombre de la "carpeta" hace imposible crearla.
    fs.writeFileSync(path.join(base, 'bloqueada'), 'x');
    const dir = path.join(base, 'bloqueada', 'sub');
    const res = writeRunLog(dir, 'texto');

    assert.equal(res.written, false);
    assert.notEqual(res.error, null);
});
