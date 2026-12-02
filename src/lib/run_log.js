// src/lib/run_log.js
// Bitácora de la última ejecución.
//
// Motivo: cuando el docente ve hojas vacías, la ventana negra se cierra, se
// tapa o se ignora. Dejando un .txt en ARCHIVOS_COMPLETADOS podemos ver qué
// recibió el servidor, qué emparejó y cuántas notas escribió, sin depender de
// la pantalla ni de abrir el Excel.

const fs = require('fs');
const path = require('path');

const RUN_LOG_NAME = 'ultima-ejecucion.txt';

function formatDate(fecha) {
    const d = fecha instanceof Date ? fecha : new Date();
    try {
        return d.toLocaleString('es-AR');
    } catch {
        return d.toISOString();
    }
}

function buildRunLog({ tipo, fecha, terms, report = {}, saved = {}, extra = {} }) {
    const lineas = [];
    const sep = '---------------------------------------------';

    lineas.push(sep);
    lineas.push(`Fecha: ${formatDate(fecha)}`);
    lineas.push(`Tipo: ${tipo || 'DESCONOCIDO'}`);
    lineas.push(`Programa: ${extra.programa || 'desconocido'}`);
    if (extra.carpetaSalida) lineas.push(`Carpeta de salida: ${extra.carpetaSalida}`);
    lineas.push(`Archivo guardado: ${saved.savedFileName || '(no guardado)'}`);
    if (saved.renamed) {
        lineas.push('Aviso: el nombre original estaba bloqueado, así que se guardó con nombre numerado.');
    }
    if (Array.isArray(terms) && terms.length) {
        lineas.push(`Hojas pedidas: ${terms.join(', ')}`);
    }
    if (typeof extra.receivedPlanillas === 'number') {
        lineas.push(`Planillas recibidas por el servidor: ${extra.receivedPlanillas}`);
    }
    if (typeof extra.receivedCentralBytes === 'number') {
        lineas.push(`Centralizadora recibida: ${extra.receivedCentralBytes} bytes`);
    }
    if (extra.centralSheets) {
        lineas.push(`Hojas de la Centralizadora: ${extra.centralSheets}`);
    }
    if (extra.minGrade !== undefined) {
        lineas.push(`Mínimo de nota: ${extra.minGrade === null ? 'sin filtro' : extra.minGrade}`);
    }

    lineas.push(`Notas volcadas: ${report.totalNotasCargadas || 0}`);

    const porTermino = report.notasPorTermino || {};
    const detalle = Object.entries(porTermino).map(([term, count]) => `${term}=${count}`).join('  ');
    if (detalle) lineas.push(`Por hoja: ${detalle}`);

    if (report.totalNotasOmitidas) {
        lineas.push(`Notas omitidas por el mínimo: ${report.totalNotasOmitidas}`);
    }

    const planillas = report.planillasResultados || [];
    if (planillas.length) {
        lineas.push('Planillas:');
        for (const p of planillas) {
            const partes = [
                p.fileName || '(sin nombre)',
                `materia: ${p.detectedSubject || '(no detectada)'}`,
                `columna: ${p.matchedCol === undefined || p.matchedCol === null ? '(ninguna)' : p.matchedCol}`,
                `estado: ${p.status || '(sin estado)'}`
            ];
            lineas.push(`  - ${partes.join(' | ')}`);
        }
    }

    const advertencias = report.advertencias || [];
    if (advertencias.length) {
        lineas.push('Advertencias:');
        for (const a of advertencias) {
            lineas.push(`  [${a.tipo || 'AVISO'}] ${a.mensaje || ''}`);
        }
    }

    lineas.push(sep);
    return lineas.join('\r\n');
}

/**
 * Escribe la bitácora en `dir`. Nunca lanza: un problema al escribir el
 * diagnóstico no puede romper la respuesta al docente.
 *
 * @returns {{ written: boolean, filePath: string|null, error: Error|null }}
 */
function writeRunLog(dir, contenido) {
    const filePath = path.join(dir, RUN_LOG_NAME);
    try {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(filePath, contenido, 'utf8');
        return { written: true, filePath, error: null };
    } catch (err) {
        return { written: false, filePath: null, error: err };
    }
}

module.exports = { buildRunLog, writeRunLog, RUN_LOG_NAME };
