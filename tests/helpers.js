// tests/helpers.js - Constructores de libros Excel mínimos para los tests
const ExcelJS = require('exceljs');

const SUBJECT = 'Matemática';

/**
 * Centralizadora con una sola materia y los alumnos indicados.
 * students: [{ dni, name, grades: { '1c': 5, '2c': 6, 'final': 7, 'definitiva': 8 } }]
 */
async function buildCentralizadora(students) {
    const wb = new ExcelJS.Workbook();
    const terms = [
        ['1C', '1c'],
        ['2C', '2c'],
        ['Final', 'final'],
        ['Definitiva', 'definitiva']
    ];

    for (const [sheetName, key] of terms) {
        const ws = wb.addWorksheet(sheetName);
        ws.getRow(2).getCell(1).value = 'PLANILLA CENTRALIZADORA';
        ws.getRow(7).getCell(1).value = 'N°';
        ws.getRow(7).getCell(2).value = 'APELLIDO Y NOMBRE';
        ws.getRow(7).getCell(3).value = 'DNI';
        ws.getRow(7).getCell(4).value = SUBJECT;

        students.forEach((st, idx) => {
            const row = ws.getRow(8 + idx);
            row.getCell(1).value = idx + 1;
            row.getCell(2).value = st.name;
            row.getCell(3).value = st.dni;
            const grade = st.grades ? st.grades[key] : null;
            if (grade !== undefined && grade !== null) row.getCell(4).value = grade;
        });
    }

    return wb.xlsx.writeBuffer();
}

/**
 * Libreta con una hoja por alumno. Filas: 12=2º cuatrimestre, 13=final, 17=definitiva.
 */
async function buildLibretas(students) {
    const wb = new ExcelJS.Workbook();

    for (const st of students) {
        const ws = wb.addWorksheet(st.name);
        ws.getRow(5).getCell(6).value = st.name;
        ws.getRow(5).getCell(16).value = st.dni;
        ws.getRow(9).getCell(4).value = SUBJECT;
        ws.getRow(12).getCell(4).value = null;
        ws.getRow(13).getCell(4).value = null;
        ws.getRow(17).getCell(4).value = null;
    }

    return wb.xlsx.writeBuffer();
}

/**
 * Fichas con una hoja por alumno. Columnas: 10=2º cuatrimestre, 11=final, 21=definitiva.
 */
async function buildFichas(students) {
    const wb = new ExcelJS.Workbook();

    for (const st of students) {
        const ws = wb.addWorksheet(st.name);
        ws.getRow(3).getCell(2).value = st.name;
        ws.getRow(3).getCell(11).value = st.dni;
        ws.getRow(10).getCell(2).value = SUBJECT;
        ws.getRow(10).getCell(10).value = null;
        ws.getRow(10).getCell(11).value = null;
        ws.getRow(10).getCell(21).value = null;
    }

    return wb.xlsx.writeBuffer();
}

async function loadBuffer(buffer) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    return wb;
}

/**
 * Planilla de materia con la estructura real de la escuela: dos filas de
 * encabezado (7 y 8), alumnos desde la fila 9 y columnas
 * 4/5 = 1º Cuatrimestre, 6 = 2º Cuatrimestre, 7 = Final, 10 = Definitiva.
 *
 * options: { subject, students:[{dni,name,grades:{'1c':..}}], terms:['1c'], footer:'texto' }
 */
async function buildPlanilla({ subject = SUBJECT, students = [], terms = ['1c'], footer = null } = {}) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('4°1°CSIPP');
    const headers = [
        'N° de Orden',
        'APELLIDO Y NOMBRES',
        'Documento Nacional de Identidad',
        '1º Cuatrimestre',
        '1º Cuatrimestre',
        '2º Cuatrimestre',
        'Calificacion Final',
        '1ª inst Rec Diciembre 2026',
        '2ª Inst Rec Marzo 2027',
        'Calif. Definitiva'
    ];

    ws.getRow(5).getCell(1).value = `Asignatura :${subject}`;
    for (const r of [7, 8]) {
        headers.forEach((h, idx) => { ws.getRow(r).getCell(idx + 1).value = h; });
    }

    students.forEach((st, idx) => {
        const row = ws.getRow(9 + idx);
        row.getCell(1).value = idx + 1;
        row.getCell(2).value = st.name;
        row.getCell(3).value = st.dni;
        const grades = st.grades || {};
        if (terms.includes('1c') && grades['1c'] !== undefined) row.getCell(4).value = grades['1c'];
        if (terms.includes('2c') && grades['2c'] !== undefined) row.getCell(6).value = grades['2c'];
        if (terms.includes('final') && grades['final'] !== undefined) row.getCell(7).value = grades['final'];
        if (terms.includes('definitiva') && grades['definitiva'] !== undefined) row.getCell(10).value = grades['definitiva'];
    });

    if (footer) {
        const r = 9 + students.length + 1;
        ws.mergeCells(r, 2, r, 10);
        ws.getRow(r).getCell(2).value = footer;
    }

    return wb.xlsx.writeBuffer();
}

module.exports = {
    SUBJECT,
    buildCentralizadora,
    buildLibretas,
    buildFichas,
    buildPlanilla,
    loadBuffer
};
