// tests/planilla-parse.test.js
// Regresión con planillas que traen fila de pie ("AUXILIAR DOCENTE", firma,
// etc.): esa fila se leía como si fuera un alumno con notas, porque las
// celdas combinadas devuelven el mismo texto en todas las columnas. Ese texto
// después se escribía en la Centralizadora como si fuera una calificación.
const test = require('node:test');
const assert = require('node:assert/strict');

const { processPlanillas, parseSubjectFile } = require('../src/lib/processor');
const { buildCentralizadora, buildPlanilla, SUBJECT } = require('./helpers');

const CENTRAL_SUBJECTS = { 4: SUBJECT };
const STUDENTS = [
    { dni: '00000001', name: 'ALUMNO UNO', grades: { '1c': 9 } },
    { dni: '00000002', name: 'ALUMNO DOS', grades: { '1c': 6 } }
];

test('la fila de pie no se toma como alumno ni como nota', async () => {
    const source = await buildPlanilla({
        students: STUDENTS,
        terms: ['1c'],
        footer: 'AUXILIAR DOCENTE'
    });

    const resultado = await parseSubjectFile(source, CENTRAL_SUBJECTS, {});

    assert.equal(resultado.students.length, 2);
    for (const alumno of resultado.students) {
        assert.equal(typeof alumno.grades['2c'], 'object');
        assert.equal(alumno.grades['2c'], null);
        assert.equal(alumno.grades['final'], null);
        assert.equal(alumno.grades['definitiva'], null);
    }
    assert.deepEqual(resultado.termsConNotas, ['1c']);
});

test('acepta notas escritas como texto', async () => {
    const source = await buildPlanilla({
        students: [{ dni: '00000001', name: 'ALUMNO UNO', grades: { '1c': '7' } }],
        terms: ['1c']
    });

    const resultado = await parseSubjectFile(source, CENTRAL_SUBJECTS, {});

    assert.equal(resultado.students[0].grades['1c'], 7);
});

test('acepta notas con coma decimal', async () => {
    const source = await buildPlanilla({
        students: [{ dni: '00000001', name: 'ALUMNO UNO', grades: { '1c': '7,5' } }],
        terms: ['1c']
    });

    const resultado = await parseSubjectFile(source, CENTRAL_SUBJECTS, {});

    assert.equal(resultado.students[0].grades['1c'], 7.5);
});

test('processPlanillas informa en cuántas planillas hay notas de cada hoja', async () => {
    const central = await buildCentralizadora(STUDENTS);
    // Las dos planillas solo tienen notas de 1º cuatrimestre.
    const planillaA = await buildPlanilla({ students: STUDENTS, terms: ['1c'], footer: 'AUXILIAR DOCENTE' });
    const planillaB = await buildPlanilla({ students: STUDENTS, terms: ['1c'] });

    const { report } = await processPlanillas({
        centralizadoraSource: central,
        planillasSources: [
            { name: 'a.xlsx', source: planillaA },
            { name: 'b.xlsx', source: planillaB }
        ],
        terms: ['1c', '2c', 'final', 'definitiva'],
        overwrite: true
    });

    assert.deepEqual(report.planillasConNotasPorTermino, { '1c': 2, '2c': 0, final: 0, definitiva: 0 });
    assert.equal(report.planillasConNotas, 2);
    // Nada de texto escrito como nota: solo las 2 notas reales de 1º cuatrimestre.
    assert.equal(report.totalNotasCargadas, 4);
});
