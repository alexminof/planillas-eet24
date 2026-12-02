// tests/filtro-notas.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { processLibretas, processFichas, gradePassesFilter } = require('../src/lib/libretas_fichas_processor');
const { buildCentralizadora, buildLibretas, buildFichas, loadBuffer } = require('./helpers');

const ALUMNO = {
    dni: '00000001',
    name: 'ALUMNO UNO',
    grades: { '2c': 4, 'final': 6, 'definitiva': 7 }
};

test('gradePassesFilter: con mínimo 6 solo acepta números >= 6', () => {
    assert.equal(gradePassesFilter(6, 6), true);
    assert.equal(gradePassesFilter(6.5, 6), true);
    assert.equal(gradePassesFilter(10, 6), true);
    assert.equal(gradePassesFilter(5.9, 6), false);
    assert.equal(gradePassesFilter(0, 6), false);
    assert.equal(gradePassesFilter('6', 6), true);
    assert.equal(gradePassesFilter('5,5', 6), false);
    assert.equal(gradePassesFilter('A', 6), false);
    assert.equal(gradePassesFilter(null, 6), false);
});

test('gradePassesFilter: sin mínimo se acepta cualquier nota existente', () => {
    assert.equal(gradePassesFilter(4, null), true);
    assert.equal(gradePassesFilter('A', null), true);
    assert.equal(gradePassesFilter(null, null), false);
});

test('processLibretas con mínimo 6 omite las notas desaprobadas', async () => {
    const central = await buildCentralizadora([ALUMNO]);
    const libretas = await buildLibretas([ALUMNO]);

    const { report, outputBuffer } = await processLibretas({
        centralSource: central,
        libretasSource: libretas,
        terms: ['2c', 'final', 'definitiva'],
        minGrade: 6
    });

    const wb = await loadBuffer(outputBuffer);
    const ws = wb.getWorksheet('ALUMNO UNO');

    assert.equal(ws.getRow(12).getCell(4).value, null, 'la nota 4 de 2º cuatrimestre no debe volcarse');
    assert.equal(ws.getRow(13).getCell(4).value, 6, 'la nota 6 de final debe volcarse');
    assert.equal(ws.getRow(17).getCell(4).value, 7, 'la nota 7 de definitiva debe volcarse');

    assert.equal(report.totalNotasCargadas, 2);
    assert.equal(report.totalNotasOmitidas, 1);
    assert.equal(report.minimaAplicada, 6);
    assert.equal(report.alumnosActualizados, 1);
});

test('processLibretas sin mínimo conserva el comportamiento anterior', async () => {
    const central = await buildCentralizadora([ALUMNO]);
    const libretas = await buildLibretas([ALUMNO]);

    const { report, outputBuffer } = await processLibretas({
        centralSource: central,
        libretasSource: libretas,
        terms: ['2c', 'final', 'definitiva'],
        minGrade: null
    });

    const wb = await loadBuffer(outputBuffer);
    const ws = wb.getWorksheet('ALUMNO UNO');

    assert.equal(ws.getRow(12).getCell(4).value, 4);
    assert.equal(ws.getRow(13).getCell(4).value, 6);
    assert.equal(ws.getRow(17).getCell(4).value, 7);
    assert.equal(report.totalNotasCargadas, 3);
    assert.equal(report.totalNotasOmitidas, 0);
    assert.equal(report.minimaAplicada, null);
});

test('processLibretas no escribe notas no numéricas cuando hay mínimo', async () => {
    const alumno = { dni: '00000002', name: 'ALUMNO DOS', grades: { '2c': 'A', 'final': 8, 'definitiva': null } };
    const central = await buildCentralizadora([alumno]);
    const libretas = await buildLibretas([alumno]);

    const { report, outputBuffer } = await processLibretas({
        centralSource: central,
        libretasSource: libretas,
        terms: ['2c', 'final', 'definitiva'],
        minGrade: 6
    });

    const wb = await loadBuffer(outputBuffer);
    const ws = wb.getWorksheet('ALUMNO DOS');

    assert.equal(ws.getRow(12).getCell(4).value, null);
    assert.equal(ws.getRow(13).getCell(4).value, 8);
    assert.equal(ws.getRow(17).getCell(4).value, null);
    assert.equal(report.totalNotasCargadas, 1);
    assert.equal(report.totalNotasOmitidas, 1);
});

test('processFichas con mínimo 6 omite las notas desaprobadas', async () => {
    const central = await buildCentralizadora([ALUMNO]);
    const fichas = await buildFichas([ALUMNO]);

    const { report, outputBuffer } = await processFichas({
        centralSource: central,
        fichasSource: fichas,
        terms: ['2c', 'final', 'definitiva'],
        minGrade: 6
    });

    const wb = await loadBuffer(outputBuffer);
    const ws = wb.getWorksheet('ALUMNO UNO');

    assert.equal(ws.getRow(10).getCell(10).value, null, 'la nota 4 de 2º cuatrimestre no debe volcarse');
    assert.equal(ws.getRow(10).getCell(11).value, 6);
    assert.equal(ws.getRow(10).getCell(21).value, 7);
    assert.equal(report.totalNotasCargadas, 2);
    assert.equal(report.totalNotasOmitidas, 1);
});

test('processFichas sin mínimo vuelca todas las notas', async () => {
    const central = await buildCentralizadora([ALUMNO]);
    const fichas = await buildFichas([ALUMNO]);

    const { report, outputBuffer } = await processFichas({
        centralSource: central,
        fichasSource: fichas,
        terms: ['2c', 'final', 'definitiva'],
        minGrade: null
    });

    const wb = await loadBuffer(outputBuffer);
    const ws = wb.getWorksheet('ALUMNO UNO');

    assert.equal(ws.getRow(10).getCell(10).value, 4);
    assert.equal(ws.getRow(10).getCell(11).value, 6);
    assert.equal(ws.getRow(10).getCell(21).value, 7);
    assert.equal(report.totalNotasCargadas, 3);
});
