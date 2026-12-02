// lib/libretas_fichas_processor.js
const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');
const { matchSubjectToColumn, normalizeText, normalizeDNI } = require('./matcher');
const { extractCentralSubjects, mapCentralWorksheets } = require('./processor');

function extractCellValue(cell) {
    if (!cell) return null;
    let val = cell.value;
    if (val === null || val === undefined) return null;
    if (typeof val === 'object') {
        if (val.result !== undefined && val.result !== null) val = val.result;
        else if (val.richText) val = val.richText.map(t => t.text).join('');
        else if (val.text) val = val.text;
    }
    if (typeof val === 'number') {
        if (Math.floor(val) === val) return val;
        return Math.round(val * 10) / 10;
    }
    let str = val.toString().trim();
    if (str === '') return null;
    if (/^\d+(\.\d+)?$/.test(str)) {
        const num = parseFloat(str);
        return isNaN(num) ? str : num;
    }
    return str;
}

/**
 * Convierte una nota en número. Devuelve null si el valor no es numérico
 * (por ejemplo "A", "S/D", "-").
 */
function parseGradeNumber(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const str = String(value).trim().replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(str)) return null;
    const num = parseFloat(str);
    return Number.isFinite(num) ? num : null;
}

/**
 * Decide si una nota debe volcarse en libretas/fichas.
 * - Sin nota: no se escribe.
 * - Con `minGrade` numérico: solo se escriben notas numéricas >= minGrade.
 *   Las notas no numéricas o menores al mínimo se omiten.
 * - Con `minGrade` null/undefined: se escriben todas las notas.
 */
function gradePassesFilter(grade, minGrade) {
    if (grade === null || grade === undefined || grade === '') return false;
    if (minGrade === null || minGrade === undefined) return true;
    const num = parseGradeNumber(grade);
    if (num === null) return false;
    return num >= minGrade;
}

/**
 * Extrae todos los alumnos y sus notas desde una Centralizadora ya completada
 */
async function extractCentralizadoraData(centralSource) {
    const wb = new ExcelJS.Workbook();
    if (typeof centralSource === 'string') {
        if (!fs.existsSync(centralSource)) throw new Error(`Centralizadora no encontrada: ${centralSource}`);
        await wb.xlsx.readFile(centralSource);
    } else if (Buffer.isBuffer(centralSource)) {
        await wb.xlsx.load(centralSource);
    } else {
        throw new Error('Fuente de centralizadora no válida.');
    }

    const sheets = mapCentralWorksheets(wb);
    const baseSheet = sheets['1c'] || sheets['2c'] || sheets['final'] || wb.worksheets[0];
    const { headerRow, subjects } = extractCentralSubjects(baseSheet);

    const studentsByDni = {};
    const studentsByName = {};

    const termKeys = ['1c', '2c', 'final', 'definitiva'];
    for (const term of termKeys) {
        const s = sheets[term];
        if (!s) continue;

        for (let r = headerRow + 1; r <= s.rowCount; r++) {
            const rawDni = s.getRow(r).getCell(3).value;
            const dni = normalizeDNI(rawDni);
            const name = (s.getRow(r).getCell(2).value || '').toString().trim();

            if (!dni && !name) continue;

            const targetKey = dni || normalizeText(name);
            if (!studentsByDni[targetKey]) {
                const record = {
                    dni,
                    name,
                    grades: { '1c': {}, '2c': {}, 'final': {}, 'definitiva': {} }
                };
                if (dni) studentsByDni[dni] = record;
                if (name) studentsByName[normalizeText(name)] = record;
            }

            const record = (dni && studentsByDni[dni]) ? studentsByDni[dni] : studentsByName[normalizeText(name)];

            for (const colIdx of Object.keys(subjects)) {
                const c = Number(colIdx);
                const cellVal = extractCellValue(s.getRow(r).getCell(c));
                if (cellVal !== null && cellVal !== undefined && cellVal !== '') {
                    record.grades[term][c] = cellVal;
                }
            }
        }
    }

    return { subjects, studentsByDni, studentsByName };
}

function buildReport(tipo, workbook, minGrade, startTime) {
    return {
        tipo,
        totalHojas: workbook.worksheets.length,
        alumnosActualizados: 0,
        totalNotasCargadas: 0,
        totalNotasOmitidas: 0,
        minimaAplicada: (minGrade === null || minGrade === undefined) ? null : minGrade,
        detalleAlumnos: [],
        advertencias: [],
        startTime,
        durationMs: 0
    };
}

/**
 * Vuelca las notas de la Centralizadora a la Libreta de Calificaciones.
 * Solo se escriben notas que pasan `gradePassesFilter` (por defecto: todas).
 */
async function processLibretas(params) {
    const {
        centralSource,
        libretasSource,
        outputPath = null,
        terms = ['2c', 'final', 'definitiva'],
        overwrite = true,
        minGrade = null
    } = params;

    const startTime = new Date();
    const { subjects: centralSubjects, studentsByDni, studentsByName } = await extractCentralizadoraData(centralSource);

    const libWb = new ExcelJS.Workbook();
    if (typeof libretasSource === 'string') {
        if (!fs.existsSync(libretasSource)) throw new Error(`Archivo de Libretas no encontrado: ${libretasSource}`);
        await libWb.xlsx.readFile(libretasSource);
    } else if (Buffer.isBuffer(libretasSource)) {
        await libWb.xlsx.load(libretasSource);
    } else {
        throw new Error('Fuente de libretas no válida.');
    }

    const report = buildReport('LIBRETAS', libWb, minGrade, startTime);

    // Fila de cada término en la libreta:
    // Fila 11: 1º Cuatrimestre | Fila 12: 2º Cuatrimestre
    // Fila 13: Calificación Final | Fila 17: Calificación Definitiva
    const rowForTerm = {
        '1c': 11,
        '2c': 12,
        'final': 13,
        'definitiva': 17
    };

    libWb.eachSheet((sheet) => {
        // 1. Extraer DNI y Nombre del alumno (Fila 5)
        let dni = normalizeDNI(sheet.getRow(5).getCell(16).value);
        let name = (sheet.getRow(5).getCell(6).value || '').toString().trim();

        if (!dni) {
            sheet.getRow(5).eachCell(cell => {
                const d = normalizeDNI(cell.value);
                if (d && d.length >= 7 && d.length <= 9) dni = d;
            });
        }

        const student = (dni && studentsByDni[dni]) ? studentsByDni[dni] : (name ? studentsByName[normalizeText(name)] : null);

        if (!student) {
            // Si la hoja no tiene DNI de alumno, puede ser plantilla en blanco
            if (dni) {
                report.advertencias.push({
                    tipo: 'ALUMNO_NO_EN_CENTRALIZADORA',
                    hoja: sheet.name,
                    mensaje: `El alumno de la hoja "${sheet.name}" (DNI ${dni}) no se encontró en la Centralizadora.`
                });
            }
            return;
        }

        const detalle = {
            hoja: sheet.name,
            nombre: student.name || name,
            dni: student.dni || dni,
            notasCargadas: 0,
            notasOmitidas: 0
        };

        // 2. Mapear columnas de asignaturas en Fila 9 (descartar inasistencias)
        for (let c = 4; c <= 25; c++) {
            // En las libretas oficiales las columnas R (18) y S (19) corresponden a Inasistencias
            if (c >= 18) continue;

            const r8Val = (sheet.getRow(8).getCell(c).value || '').toString().toLowerCase();
            const r9Val = (sheet.getRow(9).getCell(c).value || '').toString().toLowerCase();
            const r10Val = (sheet.getRow(10).getCell(c).value || '').toString().toLowerCase();

            if (r8Val.includes('inasistencia') || r9Val.includes('inasistencia') || r10Val.includes('inasistencia') ||
                r9Val.includes('justificada') || r10Val.includes('justificada')) {
                continue;
            }

            const subName = sheet.getRow(9).getCell(c).value;
            if (!subName) continue;

            const centCol = matchSubjectToColumn(subName, centralSubjects);
            if (!centCol) continue;

            // 3. Volcar notas de los términos seleccionados que pasen el filtro
            for (const term of terms) {
                const targetRow = rowForTerm[term];
                if (!targetRow) continue;

                const grade = student.grades[term] ? student.grades[term][centCol] : null;
                if (grade === null || grade === undefined || grade === '') continue;

                if (!gradePassesFilter(grade, minGrade)) {
                    detalle.notasOmitidas++;
                    report.totalNotasOmitidas++;
                    continue;
                }

                const cell = sheet.getRow(targetRow).getCell(c);
                const currentVal = extractCellValue(cell);

                if (currentVal === null || currentVal === '' || overwrite) {
                    cell.value = parseGradeNumber(grade) !== null ? parseGradeNumber(grade) : grade;
                    detalle.notasCargadas++;
                    report.totalNotasCargadas++;
                }
            }
        }

        if (detalle.notasCargadas > 0) {
            report.alumnosActualizados++;
            report.detalleAlumnos.push(detalle);
        }
    });

    let outputBuffer = null;
    if (outputPath) {
        const dir = path.dirname(outputPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        await libWb.xlsx.writeFile(outputPath);
        report.outputPath = outputPath;
    } else {
        outputBuffer = await libWb.xlsx.writeBuffer();
    }

    report.endTime = new Date();
    report.durationMs = report.endTime - startTime;

    return { report, outputBuffer, outputPath: report.outputPath };
}

/**
 * Vuelca las notas de la Centralizadora a las Fichas de Alumnos.
 * Solo se escriben notas que pasan `gradePassesFilter` (por defecto: todas).
 */
async function processFichas(params) {
    const {
        centralSource,
        fichasSource,
        outputPath = null,
        terms = ['2c', 'final', 'definitiva'],
        overwrite = true,
        minGrade = null
    } = params;

    const startTime = new Date();
    const { subjects: centralSubjects, studentsByDni, studentsByName } = await extractCentralizadoraData(centralSource);

    const fichaWb = new ExcelJS.Workbook();
    if (typeof fichasSource === 'string') {
        if (!fs.existsSync(fichasSource)) throw new Error(`Archivo de Fichas no encontrado: ${fichasSource}`);
        await fichaWb.xlsx.readFile(fichasSource);
    } else if (Buffer.isBuffer(fichasSource)) {
        await fichaWb.xlsx.load(fichasSource);
    } else {
        throw new Error('Fuente de fichas no válida.');
    }

    const report = buildReport('FICHAS', fichaWb, minGrade, startTime);

    // Columna de cada término en la ficha:
    // Col 8 (H): 1º Cuatrimestre | Col 10 (J): 2º Cuatrimestre
    // Col 11 (K): Calificación Final | Col 21 (U): Calificación Definitiva
    const colForTerm = {
        '1c': 8,
        '2c': 10,
        'final': 11,
        'definitiva': 21
    };

    fichaWb.eachSheet((sheet) => {
        // 1. Extraer DNI y Nombre del alumno (Fila 3)
        let dni = normalizeDNI(sheet.getRow(3).getCell(11).value) || normalizeDNI(sheet.getRow(3).getCell(12).value);
        let name = (sheet.getRow(3).getCell(2).value || sheet.name || '').toString().trim();

        if (!dni) {
            sheet.getRow(3).eachCell(cell => {
                const d = normalizeDNI(cell.value);
                if (d && d.length >= 7 && d.length <= 9) dni = d;
            });
        }

        const student = (dni && studentsByDni[dni]) ? studentsByDni[dni] : (name ? studentsByName[normalizeText(name)] : null);

        if (!student) {
            // Ignorar hojas vacías de plantilla tipo 'Hoja1', 'Hoja2'
            if (dni) {
                report.advertencias.push({
                    tipo: 'ALUMNO_NO_EN_CENTRALIZADORA',
                    hoja: sheet.name,
                    mensaje: `El alumno de la ficha "${sheet.name}" (DNI ${dni}) no se encontró en la Centralizadora.`
                });
            }
            return;
        }

        const detalle = {
            hoja: sheet.name,
            nombre: student.name || name,
            dni: student.dni || dni,
            notasCargadas: 0,
            notasOmitidas: 0
        };

        // 2. Recorrer asignaturas (Fila 10 hasta la 25 aproximadamente)
        for (let r = 10; r <= 25; r++) {
            const subName = sheet.getRow(r).getCell(2).value;
            if (!subName) continue;

            const cleanSub = cleanSubject(subName);
            if (!cleanSub) continue;

            const centCol = matchSubjectToColumn(cleanSub, centralSubjects);
            if (!centCol) continue;

            // 3. Volcar notas de los términos seleccionados que pasen el filtro
            for (const term of terms) {
                const targetCol = colForTerm[term];
                if (!targetCol) continue;

                const grade = student.grades[term] ? student.grades[term][centCol] : null;
                if (grade === null || grade === undefined || grade === '') continue;

                if (!gradePassesFilter(grade, minGrade)) {
                    detalle.notasOmitidas++;
                    report.totalNotasOmitidas++;
                    continue;
                }

                const cell = sheet.getRow(r).getCell(targetCol);
                const currentVal = extractCellValue(cell);

                if (currentVal === null || currentVal === '' || overwrite) {
                    cell.value = parseGradeNumber(grade) !== null ? parseGradeNumber(grade) : grade;
                    detalle.notasCargadas++;
                    report.totalNotasCargadas++;
                }
            }
        }

        if (detalle.notasCargadas > 0) {
            report.alumnosActualizados++;
            report.detalleAlumnos.push(detalle);
        }
    });

    let outputBuffer = null;
    if (outputPath) {
        const dir = path.dirname(outputPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        await fichaWb.xlsx.writeFile(outputPath);
        report.outputPath = outputPath;
    } else {
        outputBuffer = await fichaWb.xlsx.writeBuffer();
    }

    report.endTime = new Date();
    report.durationMs = report.endTime - startTime;

    return { report, outputBuffer, outputPath: report.outputPath };
}

function cleanSubject(val) {
    if (!val) return null;
    if (typeof val === 'object') {
        if (val.richText) val = val.richText.map(t => t.text).join('');
        else if (val.text) val = val.text;
        else val = val.toString();
    }
    const s = val.toString().trim();
    if (s.toLowerCase().includes('asignaturas pendientes') || s.toLowerCase().includes('proviene de') || s.includes('[object')) {
        return null;
    }
    return s;
}

module.exports = {
    extractCentralizadoraData,
    processLibretas,
    processFichas,
    gradePassesFilter,
    parseGradeNumber
};
