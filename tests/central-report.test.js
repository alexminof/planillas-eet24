// tests/central-report.test.js
// El reporte tiene que decir qué hojas encontró en la Centralizadora y si algún
// término pedido quedó sin hoja. Sin eso, un archivo "vacío" es indistinguible
// de un archivo donde el programa no escribió por no encontrar la hoja.
const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');

const { processPlanillas } = require('../src/lib/processor');
const { buildCentralizadora } = require('./helpers');

test('reporta las hojas de la Centralizadora y no marca faltantes cuando están todas', async () => {
    const source = await buildCentralizadora([]);

    const { report } = await processPlanillas({
        centralizadoraSource: source,
        planillasSources: [],
        terms: ['1c', '2c', 'final', 'definitiva'],
        overwrite: true
    });

    assert.deepEqual(report.centralSheets, ['1C', '2C', 'Final', 'Definitiva']);
    assert.deepEqual(report.hojasNoMapeadas, []);
});

test('reconoce la hoja con nombre raro y detecta el término que no tiene hoja', async () => {
    const base = await buildCentralizadora([]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(base);
    wb.getWorksheet('Definitiva').name = 'definitiva ';
    const source = await wb.xlsx.writeBuffer();

    const { report } = await processPlanillas({
        centralizadoraSource: source,
        planillasSources: [],
        terms: ['1c', '2c', 'final', 'definitiva', 'extra'],
        overwrite: true
    });

    assert.deepEqual(report.centralSheets, ['1C', '2C', 'Final', 'definitiva ']);
    assert.deepEqual(report.hojasNoMapeadas, ['extra']);
});
