// tests/file-output.test.js
// Regresión: si el archivo de salida está bloqueado (abierto en Excel), el
// servidor NO debe reportar éxito silencioso; debe guardar con otro nombre.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { writeFileWithFallback } = require('../src/lib/file_output');

function makeScratchDir() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'planillas-out-'));
}

test('writeFileWithFallback escribe el nombre pedido cuando no hay bloqueo', () => {
    const dir = makeScratchDir();
    const buffer = Buffer.from('contenido');

    const result = writeFileWithFallback(dir, 'Centralizadora_COMPLETADA.xlsx', buffer);

    assert.equal(result.renamed, false);
    assert.equal(result.fileName, 'Centralizadora_COMPLETADA.xlsx');
    assert.equal(result.error, null);
    assert.ok(result.physicalPath.endsWith('Centralizadora_COMPLETADA.xlsx'));
    assert.deepEqual(fs.readFileSync(result.physicalPath), buffer);
    assert.equal(fs.existsSync(path.join(dir, 'Centralizadora_COMPLETADA.xlsx')), true);
});

test('writeFileWithFallback usa un nombre numerado cuando el destino no se puede escribir', () => {
    const dir = makeScratchDir();
    // Un directorio con el nombre del archivo hace fallar la escritura, igual
    // que un archivo abierto y bloqueado por Excel.
    fs.mkdirSync(path.join(dir, 'Centralizadora_COMPLETADA.xlsx'));

    const result = writeFileWithFallback(dir, 'Centralizadora_COMPLETADA.xlsx', Buffer.from('nuevo'));

    assert.equal(result.renamed, true);
    assert.equal(result.fileName, 'Centralizadora_COMPLETADA (2).xlsx');
    assert.equal(result.error, null);
    assert.equal(fs.readFileSync(result.physicalPath, 'utf8'), 'nuevo');
});

test('writeFileWithFallback devuelve el error cuando no puede escribir en ningun lado', () => {
    const dir = path.join(makeScratchDir(), 'no-existe');
    const result = writeFileWithFallback(dir, 'x.xlsx', Buffer.from('a'));

    assert.equal(result.physicalPath, null);
    assert.notEqual(result.error, null);
});
