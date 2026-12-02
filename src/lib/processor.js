// lib/processor.js
const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');
const { normalizeText, normalizeDNI, cleanSubjectName, matchSubjectToColumn } = require('./matcher');

// Claves de los períodos y su orden, en un solo lugar.
const TERM_KEYS = ['1c', '2c', 'final', 'definitiva'];

function extractCellValue(cell) {
    if (!cell) return null;
    let val = cell.value;
    if (val === null || val === undefined) return null;

    // Si es un objeto de fórmula
    if (typeof val === 'object') {
        if (val.result !== undefined && val.result !== null) {
            val = val.result;
        } else if (val.richText) {
            val = val.richText.map(t => t.text).join('');
        } else if (val.text) {
            val = val.text;
        } else {
            val = val.toString();
        }
    }

    if (typeof val === 'number') {
        // Redondear a 2 decimales si es necesario, o mantener entero
        if (Math.floor(val) === val) return val;
        return Math.round(val * 10) / 10;
    }

    let str = val.toString().trim();
    if (str === '') return null;

    // Si es un string numérico, convertirlo a número si es entero o flotante
    if (/^\d+(\.\d+)?$/.test(str)) {
        const num = parseFloat(str);
        return isNaN(num) ? str : num;
    }

    return str;
}

/**
 * Valor de una calificación: número o texto numérico ("7", "7,5").
 * Cualquier otro texto (firmas, "AUXILIAR DOCENTE", aclaraciones) devuelve null:
 * las celdas combinadas repiten el texto del pie en todas las columnas y antes
 * eso se escribía en la Centralizadora como si fuera una nota.
 */
function extractGradeValue(cell) {
    const raw = extractCellValue(cell);
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number') return raw;
    const str = String(raw).trim().replace(',', '.');
    if (/^-?\d+(\.\d+)?$/.test(str)) return Number(str);
    return null;
}

/**
 * Identifica las hojas correspondientes en la Centralizadora
 */
function mapCentralWorksheets(workbook) {
    const sheetsMap = {
        '1c': null,
        '2c': null,
        'final': null,
        'definitiva': null
    };

    workbook.eachSheet(sheet => {
        const norm = normalizeText(sheet.name);
        if (norm.includes('1') || norm.includes('primer')) {
            if (!sheetsMap['1c']) sheetsMap['1c'] = sheet;
        } else if (norm.includes('2') || norm.includes('segundo')) {
            if (!sheetsMap['2c']) sheetsMap['2c'] = sheet;
        } else if (norm.includes('definitiv')) {
            if (!sheetsMap['definitiva']) sheetsMap['definitiva'] = sheet;
        } else if (norm.includes('final')) {
            if (!sheetsMap['final']) sheetsMap['final'] = sheet;
        }
    });

    return sheetsMap;
}

/**
 * Extrae la lista de materias de la fila de cabecera de la Centralizadora
 */
function extractCentralSubjects(sheet) {
    const subjects = {};
    // La fila de nombres de materias en la Centralizadora suele ser la 7 (o entre 6 y 9).
    // Buscamos la fila que tenga la mayor cantidad de valores de texto distintos en columnas >= 4,
    // ignorando la fila decorativa de "A  S  I  G  N  A  T  U  R  A  S".
    let headerRow = 7;
    let maxDistinct = 0;

    for (let r = 6; r <= 9; r++) {
        const distinct = new Set();
        sheet.getRow(r).eachCell((cell, col) => {
            if (col >= 4 && cell.value) {
                const val = extractCellValue(cell);
                if (val && typeof val === 'string') {
                    const clean = normalizeText(val).replace(/\s+/g, '');
                    if (clean && !clean.includes('asignatura') && !clean.includes('orden') && !clean.includes('apellido')) {
                        distinct.add(clean);
                    }
                }
            }
        });
        if (distinct.size > maxDistinct) {
            maxDistinct = distinct.size;
            headerRow = r;
        }
    }

    const row = sheet.getRow(headerRow);
    for (let c = 4; c <= 35; c++) {
        const val = extractCellValue(row.getCell(c));
        if (val && typeof val === 'string' && val.trim().length > 1) {
            const clean = normalizeText(val).replace(/\s+/g, '');
            if (!clean.includes('asignatura') && !clean.includes('orden') && !clean.includes('apellido')) {
                subjects[c] = val.trim();
            }
        }
    }

    return { headerRow, subjects };
}

/**
 * Analiza un archivo individual de materia
 */
async function parseSubjectFile(fileInput, centralSubjects, customAliases = {}) {
    let wb = new ExcelJS.Workbook();
    if (typeof fileInput === 'string') {
        await wb.xlsx.readFile(fileInput);
    } else if (Buffer.isBuffer(fileInput)) {
        await wb.xlsx.load(fileInput);
    } else {
        throw new Error('Tipo de archivo no soportado para lectura');
    }

    const sheet = wb.worksheets[0];
    if (!sheet) {
        throw new Error('La planilla no contiene hojas de cálculo');
    }

    // 1. Detectar nombre de materia
    let detectedSubject = null;
    let headerRow = -1;

    for (let r = 1; r <= 12; r++) {
        const row = sheet.getRow(r);
        for (let c = 1; c <= 10; c++) {
            const raw = (row.getCell(c).value || '').toString();
            if (/asignatura\s*:/i.test(raw)) {
                detectedSubject = raw.replace(/asignatura\s*:/i, '').trim();
            } else if (/asignatura\b/i.test(raw) && !detectedSubject) {
                detectedSubject = raw.replace(/asignatura/i, '').replace(/[:\-]/g, '').trim();
            }
            if (/documento\s*nacional|dni/i.test(raw)) {
                headerRow = r;
            }
        }
    }

    // Si no se encontró en las celdas, intentar con el nombre de la hoja o el nombre del archivo si es ruta
    if (!detectedSubject) {
        detectedSubject = sheet.name;
    }

    // 2. Emparejar con la Centralizadora
    let matchedCol = matchSubjectToColumn(detectedSubject, centralSubjects, customAliases);
    
    // Si no emparejó por nombre de asignatura, intentar por nombre de hoja o archivo
    if (!matchedCol && typeof fileInput === 'string') {
        const baseFileName = path.basename(fileInput, path.extname(fileInput));
        matchedCol = matchSubjectToColumn(baseFileName, centralSubjects, customAliases);
        if (matchedCol && !detectedSubject) detectedSubject = baseFileName;
    }

    // 3. Detectar columnas en la planilla de materia
    if (headerRow <= 0) headerRow = 8; // Fila estándar por defecto

    let dniCol = 3;
    let nameCol = 2;
    let col1c = null;
    let col2c = null;
    let colFin = null;
    let colDef = null;

    const hRow = sheet.getRow(headerRow);
    for (let c = 1; c <= 20; c++) {
        const hVal = (hRow.getCell(c).value || '').toString().toLowerCase();
        if (/documento|dni/.test(hVal)) dniCol = c;
        else if (/apellido/.test(hVal)) nameCol = c;
        else if (/1[ºer]/.test(hVal) && /cuatrimestre/.test(hVal) && col1c === null) col1c = c;
        else if (/2[ºdo]/.test(hVal) && /cuatrimestre/.test(hVal) && col2c === null) col2c = c;
        else if (/final/.test(hVal) && colFin === null) colFin = c;
        else if (/definitiva/.test(hVal) && colDef === null) colDef = c;
    }

    // Fallbacks si no se encontraron en la fila principal
    if (col1c === null) col1c = 4;
    if (col2c === null) col2c = 6;
    if (colFin === null) colFin = 7;
    if (colDef === null) colDef = 10;

    // 4. Extraer registros de alumnos
    const students = [];
    const footerKeywords = ['observac', 'firma', 'profesor', 'prof.', 'aclaracion', 'director', 'rector', 'fecha', 'colegio', 'escuela', 'pase', 'auxiliar', 'docente', 'preceptor'];

    for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const rawDni = row.getCell(dniCol).value;
        const dni = normalizeDNI(rawDni);
        let rawName = row.getCell(nameCol).value;
        
        // Si el nombre es un objeto Date o similar
        if (rawName instanceof Date || (typeof rawName === 'object' && rawName !== null && rawName.toISOString)) {
            continue; // Es una celda de fecha al pie de página
        }
        
        const name = (rawName || '').toString().trim();
        const normNameLower = name.toLowerCase();

        // Si la celda contiene palabras clave típicas de firmas o notas al pie
        if (normNameLower.startsWith('observac')) continue;
        const isFooterText = footerKeywords.some(kw => normNameLower.includes(kw));

        // Extraer notas considerando que 1º Cuatrimestre a veces ocupa col 4 o 5
        let n1 = extractGradeValue(row.getCell(col1c));
        if (n1 === null && col1c === 4) {
            n1 = extractGradeValue(row.getCell(5));
        }

        const n2 = extractGradeValue(row.getCell(col2c));
        const nFin = extractGradeValue(row.getCell(colFin));
        const nDef = extractGradeValue(row.getCell(colDef));

        const hasAnyGrade = (n1 !== null || n2 !== null || nFin !== null || nDef !== null);

        // Comprobar si la columna 1 tiene un número de orden legítimo
        const col1Val = row.getCell(1).value;
        const isOrderNumber = (typeof col1Val === 'number' && col1Val >= 1 && col1Val <= 80);

        // Si no tiene DNI ni nombre, o es un texto de pie de página sin notas
        if (!dni && !name) continue;
        if (isFooterText && !isOrderNumber && !hasAnyGrade) continue;

        // Si parece pie de firma del profesor (por ejemplo nombre del profesor debajo de la tabla sin notas ni número de orden)
        if (!isOrderNumber && !hasAnyGrade) {
            continue;
        }

        // Si el DNI tiene más de 10 dígitos (por ejemplo números de serie o códigos que no son DNI de alumnos)
        if (dni && (dni.length < 6 || dni.length > 9)) {
            // No es un DNI argentino de alumno válido
            continue;
        }

        students.push({
            dni,
            name,
            grades: {
                '1c': n1,
                '2c': n2,
                'final': nFin,
                'definitiva': nDef
            }
        });
    }

    // Qué hojas tienen realmente notas en ESTA planilla: sirve para avisar
    // cuando el docente subió, por ejemplo, las planillas del 1º cuatrimestre.
    const termsConNotas = TERM_KEYS.filter(key => students.some(s => s.grades[key] !== null));

    return {
        detectedSubject,
        matchedCol,
        matchedSubjectName: matchedCol ? centralSubjects[matchedCol] : null,
        students,
        termsConNotas
    };
}

/**
 * Función principal que procesa la centralizadora y vuelca las notas de todas las planillas
 */
async function processPlanillas(params) {
    const {
        centralizadoraSource, // Ruta al archivo o Buffer
        planillasSources,     // Array de { name, source: ruta o Buffer }
        terms = ['1c', '2c', 'final', 'definitiva'],
        overwrite = true,
        customAliases = {},
        outputPath = null
    } = params;

    const report = {
        startTime: new Date(),
        centralizadoraFile: typeof centralizadoraSource === 'string' ? path.basename(centralizadoraSource) : 'Centralizadora',
        totalPlanillasProcesadas: 0,
        planillasResultados: [],
        resumenMaterias: {},
        advertencias: [],
        totalNotasCargadas: 0,
        totalAlumnosImpactados: new Set(),
        planillasConNotas: 0,
        planillasConNotasPorTermino: { '1c': 0, '2c': 0, 'final': 0, 'definitiva': 0 },
        outputPath: null
    };

    // 1. Cargar Centralizadora
    const centWb = new ExcelJS.Workbook();
    if (typeof centralizadoraSource === 'string') {
        if (!fs.existsSync(centralizadoraSource)) {
            throw new Error(`El archivo centralizadora no existe: ${centralizadoraSource}`);
        }
        await centWb.xlsx.readFile(centralizadoraSource);
    } else if (Buffer.isBuffer(centralizadoraSource)) {
        await centWb.xlsx.load(centralizadoraSource);
    } else {
        throw new Error('Fuente de centralizadora no válida.');
    }

    // 2. Mapear hojas de la centralizadora
    const sheetsMap = mapCentralWorksheets(centWb);
    const baseSheet = sheetsMap['1c'] || sheetsMap['2c'] || sheetsMap['final'] || centWb.worksheets[0];
    if (!baseSheet) {
        throw new Error('No se encontraron hojas válidas en la Centralizadora.');
    }

    // 3. Extraer materias de la centralizadora
    const { headerRow, subjects: centralSubjects } = extractCentralSubjects(baseSheet);
    report.centralSubjects = centralSubjects;

    // Diagnóstico: qué hojas tiene realmente el archivo y cuáles términos
    // pedidos quedaron sin hoja. Sin esto, "salida vacía" es ambiguo.
    report.centralSheets = centWb.worksheets.map(sheet => sheet.name);
    report.hojasNoMapeadas = (terms || []).filter(term => !sheetsMap[term]);

    // 4. Mapear alumnos de la centralizadora (DNI -> Fila, y Nombre -> Fila como respaldo)
    const dniToRow = {};
    const nameToRow = {};
    for (let r = headerRow + 1; r <= baseSheet.rowCount; r++) {
        const rawDni = baseSheet.getRow(r).getCell(3).value;
        const rawName = baseSheet.getRow(r).getCell(2).value;
        const dni = normalizeDNI(rawDni);
        const name = (rawName || '').toString().trim();

        if (dni) {
            dniToRow[dni] = { row: r, name };
        }
        if (name) {
            nameToRow[normalizeText(name)] = { row: r, dni };
        }
    }

    // 5. Procesar cada planilla de materia
    for (const item of planillasSources) {
        const fileName = item.name || (typeof item.source === 'string' ? path.basename(item.source) : 'Planilla');
        const planResult = {
            fileName,
            detectedSubject: null,
            matchedSubject: null,
            matchedCol: null,
            alumnosEncontrados: 0,
            notasCargadas: { '1c': 0, '2c': 0, 'final': 0, 'definitiva': 0 },
            alumnosNoEncontrados: [],
            status: 'OK'
        };

        try {
            const parsed = await parseSubjectFile(item.source, centralSubjects, customAliases);
            planResult.detectedSubject = parsed.detectedSubject;
            planResult.matchedCol = parsed.matchedCol;
            planResult.matchedSubject = parsed.matchedSubjectName;
            planResult.alumnosEncontrados = parsed.students.length;
            planResult.termsConNotas = parsed.termsConNotas || [];

            if (!parsed.matchedCol) {
                planResult.status = 'NO_MATCH';
                report.advertencias.push({
                    tipo: 'MATERIA_NO_COINCIDE',
                    archivo: fileName,
                    materiaDetectada: parsed.detectedSubject,
                    mensaje: `No se encontró una columna correspondiente en la Centralizadora para "${parsed.detectedSubject}".`
                });
                report.planillasResultados.push(planResult);
                continue;
            }

            // Vuelco de notas en las hojas de la Centralizadora
            for (const student of parsed.students) {
                // Localizar fila en centralizadora
                let targetRow = null;
                if (student.dni && dniToRow[student.dni]) {
                    targetRow = dniToRow[student.dni].row;
                } else if (student.name) {
                    const normName = normalizeText(student.name);
                    if (nameToRow[normName]) {
                        targetRow = nameToRow[normName].row;
                    }
                }

                if (!targetRow) {
                    planResult.alumnosNoEncontrados.push({
                        dni: student.dni,
                        nombre: student.name
                    });
                    report.advertencias.push({
                        tipo: 'ALUMNO_NO_ENCONTRADO',
                        archivo: fileName,
                        materia: parsed.matchedSubjectName,
                        dni: student.dni,
                        nombre: student.name,
                        mensaje: `El alumno ${student.name} (DNI ${student.dni}) no figura en la Centralizadora.`
                    });
                    continue;
                }

                // Cargar cada término seleccionado
                for (const termKey of terms) {
                    const sheet = sheetsMap[termKey];
                    if (!sheet) continue;

                    const grade = student.grades[termKey];
                    if (grade === null || grade === undefined || grade === '') continue;

                    const cell = sheet.getRow(targetRow).getCell(parsed.matchedCol);
                    const currentVal = extractCellValue(cell);

                    // Comprobar si se sobrescribe o solo rellena vacíos
                    if (currentVal === null || currentVal === '' || overwrite) {
                        cell.value = grade;
                        planResult.notasCargadas[termKey]++;
                        report.totalNotasCargadas++;
                        report.totalAlumnosImpactados.add(student.dni || student.name);
                    }
                }
            }

            report.totalPlanillasProcesadas++;
            report.planillasConNotas++;
            for (const termKey of planResult.termsConNotas) {
                if (report.planillasConNotasPorTermino[termKey] !== undefined) {
                    report.planillasConNotasPorTermino[termKey]++;
                }
            }
        } catch (err) {
            planResult.status = 'ERROR';
            planResult.error = err.message;
            report.advertencias.push({
                tipo: 'ERROR_ARCHIVO',
                archivo: fileName,
                mensaje: `Error al procesar archivo: ${err.message}`
            });
        }

        report.planillasResultados.push(planResult);
    }

    report.totalAlumnosImpactados = report.totalAlumnosImpactados.size;

    // 6. Guardar archivo de salida si se solicitó
    let outputBuffer = null;
    if (outputPath) {
        // Asegurar directorio
        const dir = path.dirname(outputPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        await centWb.xlsx.writeFile(outputPath);
        report.outputPath = outputPath;
    } else {
        outputBuffer = await centWb.xlsx.writeBuffer();
    }

    report.endTime = new Date();
    report.durationMs = report.endTime - report.startTime;

    return {
        report,
        outputBuffer,
        outputPath: report.outputPath
    };
}

module.exports = {
    processPlanillas,
    mapCentralWorksheets,
    extractCentralSubjects,
    parseSubjectFile
};
