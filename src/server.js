// server.js - Servidor web local para Automatización de Planillas, Libretas y Fichas
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const { processPlanillas } = require('./lib/processor');
const { processLibretas, processFichas } = require('./lib/libretas_fichas_processor');
const { writeFileWithFallback } = require('./lib/file_output');
const { buildRunLog, writeRunLog, RUN_LOG_NAME } = require('./lib/run_log');

const app = express();

// Directorio de trabajo: junto al .exe si está empaquetado, junto al proyecto si se ejecuta con Node.
function getAppDir() {
    if (typeof process.pkg !== 'undefined') return path.dirname(process.execPath);
    return path.resolve(__dirname, '..');
}

const APP_DIR = getAppDir();
const OUTPUT_DIR = path.join(APP_DIR, 'ARCHIVOS_COMPLETADOS');

// El escritorio del docente no debe romperse si la carpeta no se puede crear:
// se intenta y, si falla, los archivos igual se pueden descargar desde el navegador.
let outputDirReady = true;
try {
    if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
} catch (err) {
    outputDirReady = false;
    console.warn(`[Aviso] No se pudo crear la carpeta de salida en ${OUTPUT_DIR}: ${err.message}`);
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 } // 100 MB por archivo
});

// Cache de archivos generados (para descarga / apertura directa)
const generatedFiles = new Map();

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json({ limit: '2mb' }));

function decodeUploadName(file) {
    if (!file || !file.originalname) return 'Archivo.xlsx';
    // Multer entrega los nombres en latin1; el navegador los envía en UTF-8.
    try {
        return Buffer.from(file.originalname, 'latin1').toString('utf8');
    } catch {
        return file.originalname;
    }
}

/**
 * Normaliza el mínimo de nota recibido del cliente.
 * - '' / 'todas' / null / undefined  -> null (sin filtro)
 * - número válido                    -> ese número
 */
function parseMinGrade(raw) {
    if (raw === undefined || raw === null) return null;
    const str = String(raw).trim();
    if (str === '' || str.toLowerCase() === 'todas') return null;
    const num = Number(str.replace(',', '.'));
    if (!Number.isFinite(num)) throw new Error('El valor de nota mínima no es válido.');
    return num;
}

function parseTerms(raw, fallback) {
    if (!raw) return fallback;
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) && parsed.length > 0 ? parsed : fallback;
    } catch {
        return fallback;
    }
}

function saveAndCacheFile(buffer, originalFileName, prefix = 'ACTUALIZADA') {
    const downloadId = Date.now().toString() + '_' + Math.random().toString(36).substring(2, 7);
    const ext = path.extname(originalFileName) || '.xlsx';
    const baseName = path.basename(originalFileName, ext);
    const cleanBaseName = baseName.replace(/[<>:"/\\|?*]/g, '_');
    const downloadFileName = `${cleanBaseName}_${prefix}${ext}`;

    let physicalPath = null;
    let savedFileName = downloadFileName;
    let renamed = false;
    let saveError = null;

    if (outputDirReady) {
        try {
            if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
        } catch (err) {
            outputDirReady = false;
            console.warn(`[Aviso] No se pudo preparar la carpeta de salida: ${err.message}`);
        }
    }

    if (outputDirReady) {
        // Si el archivo está abierto en Excel, la escritura falla: se guarda con
        // otro nombre en lugar de simular que se guardó.
        const written = writeFileWithFallback(OUTPUT_DIR, downloadFileName, buffer);
        physicalPath = written.physicalPath;
        savedFileName = written.fileName;
        renamed = written.renamed;
        saveError = written.error ? written.error.message : null;
    }

    generatedFiles.set(downloadId, {
        fileName: downloadFileName,
        savedFileName,
        physicalPath,
        buffer,
        createdAt: Date.now()
    });

    // Limpieza de memoria (1 hora)
    for (const [id, item] of generatedFiles.entries()) {
        if (Date.now() - item.createdAt > 60 * 60 * 1000) generatedFiles.delete(id);
    }

    return { downloadId, downloadFileName, savedFileName, physicalPath, renamed, saveError };
}

function respondWithResult(res, { tipo, result, originalName, prefix, extra }) {
    const saved = saveAndCacheFile(result.outputBuffer, originalName, prefix);

    // El docente tiene que enterarse en la pantalla, no en un log oculto.
    result.report.advertencias = result.report.advertencias || [];
    if (result.report.totalNotasCargadas === 0) {
        result.report.advertencias.push({
            tipo: 'SIN_NOTAS',
            mensaje: 'No se volcó ninguna nota. Revisá que los archivos cargados correspondan a este curso y que tengan notas en los términos elegidos.'
        });
    }
    if (saved.renamed) {
        result.report.advertencias.push({
            tipo: 'ARCHIVO_ABIERTO_EN_EXCEL',
            mensaje: `El archivo original estaba abierto o bloqueado, así que se guardó como "${saved.savedFileName}". Cerrá Excel antes de volver a procesar para sobrescribir el mismo archivo.`
        });
    } else if (saved.saveError) {
        result.report.advertencias = result.report.advertencias || [];
        result.report.advertencias.push({
            tipo: 'NO_SE_PUDO_GUARDAR',
            mensaje: `No se pudo guardar el archivo en la carpeta ARCHIVOS_COMPLETADOS (${saved.saveError}). Usá el botón "Descargar" para bajar el resultado.`
        });
    }

    logSummary(tipo, result.report, saved, extra);

    return res.json({
        success: true,
        tipo,
        downloadId: saved.downloadId,
        downloadFileName: saved.downloadFileName,
        savedFileName: saved.savedFileName,
        physicalPath: saved.physicalPath,
        outputDir: OUTPUT_DIR,
        runLogPath: path.join(OUTPUT_DIR, RUN_LOG_NAME),
        report: result.report
    });
}

// Resumen en la ventana negra + bitácora en disco: sirve para diagnosticar sin
// abrir el Excel y sin depender de lo que se alcanza a leer en pantalla.
function logSummary(tipo, report, saved, extra = {}) {
    try {
        console.log('---------------------------------------------');
        console.log(`[${tipo}] Notas volcadas: ${report.totalNotasCargadas}`);
        if (report.notasPorTermino) {
            const detalle = Object.entries(report.notasPorTermino)
                .map(([term, count]) => `${term}=${count}`)
                .join('  ');
            console.log(`[${tipo}] Por hoja: ${detalle}`);
        }
        if (report.totalNotasOmitidas) {
            console.log(`[${tipo}] Notas omitidas por el mínimo: ${report.totalNotasOmitidas}`);
        }
        console.log(`[${tipo}] Archivo: ${saved.savedFileName}`);
        if (extra.terms) console.log(`[${tipo}] Hojas pedidas: ${extra.terms.join(', ')}`);
        if (report.hojasNoMapeadas && report.hojasNoMapeadas.length) {
            console.log(`[${tipo}] OJO: sin hoja en la Centralizadora -> ${report.hojasNoMapeadas.join(', ')}`);
        }
        console.log(`[${tipo}] Bitácora: ${path.join(OUTPUT_DIR, RUN_LOG_NAME)}`);
        console.log('---------------------------------------------');
    } catch {
        // El resumen nunca debe romper la respuesta al docente.
    }

    // La bitácora completa va a disco: la ventana negra se cierra o se tapa.
    const contenido = buildRunLog({
        tipo,
        fecha: new Date(),
        terms: extra.terms,
        report,
        saved,
        extra: {
            ...extra,
            carpetaSalida: OUTPUT_DIR,
            programa: typeof process.pkg !== 'undefined' ? 'Planillas.exe (portable)' : 'node src/server.js (desarrollo)'
        }
    });
    const escrito = writeRunLog(OUTPUT_DIR, contenido);
    if (!escrito.written) {
        console.warn(`[Aviso] No se pudo escribir la bitácora: ${escrito.error && escrito.error.message}`);
    }
}

// Resumen por término de la Centralizadora + aviso cuando una hoja pedida quedó vacía.
const TERM_LABELS = {
    '1c': '1º Cuatrimestre',
    '2c': '2º Cuatrimestre',
    'final': 'Calificación Final',
    'definitiva': 'Calificación Definitiva'
};

function summarizeCentralTerms(terms, planillasResultados) {
    const notasPorTermino = {};
    for (const term of terms) {
        notasPorTermino[term] = 0;
        for (const planilla of planillasResultados || []) {
            notasPorTermino[term] += Number(planilla?.notasCargadas?.[term] || 0);
        }
    }
    return notasPorTermino;
}

// 1. Planillas de materias -> Centralizadora
app.post('/api/process', upload.fields([
    { name: 'centralizadora', maxCount: 1 },
    { name: 'planillas', maxCount: 200 }
]), async (req, res) => {
    try {
        if (!req.files?.centralizadora?.[0]) {
            return res.status(400).json({ error: 'Seleccioná el archivo de la Planilla Centralizadora.' });
        }
        if (!req.files?.planillas?.length) {
            return res.status(400).json({ error: 'Seleccioná al menos una planilla de materia.' });
        }

        const centFile = req.files.centralizadora[0];
        const planillas = req.files.planillas.map(f => ({ name: decodeUploadName(f), source: f.buffer }));
        const terms = parseTerms(req.body.terms, ['1c', '2c', 'final', 'definitiva']);

        const result = await processPlanillas({
            centralizadoraSource: centFile.buffer,
            planillasSources: planillas,
            terms,
            overwrite: req.body.overwrite !== 'false'
        });

        result.report.notasPorTermino = summarizeCentralTerms(terms, result.report.planillasResultados);
        result.report.advertencias = result.report.advertencias || [];
        for (const term of terms) {
            if (result.report.notasPorTermino[term] === 0) {
                result.report.advertencias.push({
                    tipo: 'HOJA_SIN_NOTAS',
                    mensaje: `La hoja "${TERM_LABELS[term] || term}" no recibió ninguna nota: las planillas cargadas no tienen valores para ese término, o la hoja no existe en la Centralizadora.`
                });
            }
        }

        return respondWithResult(res, {
            tipo: 'CENTRALIZADORA',
            result,
            originalName: decodeUploadName(centFile),
            prefix: 'COMPLETADA',
            extra: {
                terms,
                receivedPlanillas: planillas.length,
                receivedCentralBytes: centFile.size,
                centralSheets: (result.report.centralSheets || []).join(' | ')
            }
        });
    } catch (err) {
        console.error('[Servidor] Error en /api/process:', err);
        return res.status(500).json({ error: err.message });
    }
});

// 2. Centralizadora -> Libretas
app.post('/api/process-libretas', upload.fields([
    { name: 'centralizadora', maxCount: 1 },
    { name: 'libretas', maxCount: 1 }
]), async (req, res) => {
    try {
        if (!req.files?.centralizadora?.[0]) {
            return res.status(400).json({ error: 'Seleccioná la Centralizadora con las notas cargadas.' });
        }
        if (!req.files?.libretas?.[0]) {
            return res.status(400).json({ error: 'Seleccioná el archivo de Libretas de Calificaciones.' });
        }

        const libFile = req.files.libretas[0];
        const termsLib = parseTerms(req.body.terms, ['2c', 'final', 'definitiva']);
        const result = await processLibretas({
            centralSource: req.files.centralizadora[0].buffer,
            libretasSource: libFile.buffer,
            terms: termsLib,
            overwrite: req.body.overwrite !== 'false',
            minGrade: parseMinGrade(req.body.minGrade)
        });

        return respondWithResult(res, {
            tipo: 'LIBRETAS',
            result,
            originalName: decodeUploadName(libFile),
            prefix: 'COMPLETADAS',
            extra: { terms: termsLib, minGrade: parseMinGrade(req.body.minGrade) }
        });
    } catch (err) {
        console.error('[Servidor] Error en /api/process-libretas:', err);
        return res.status(500).json({ error: err.message });
    }
});

// 3. Centralizadora -> Fichas
app.post('/api/process-fichas', upload.fields([
    { name: 'centralizadora', maxCount: 1 },
    { name: 'fichas', maxCount: 1 }
]), async (req, res) => {
    try {
        if (!req.files?.centralizadora?.[0]) {
            return res.status(400).json({ error: 'Seleccioná la Centralizadora con las notas cargadas.' });
        }
        if (!req.files?.fichas?.[0]) {
            return res.status(400).json({ error: 'Seleccioná el archivo de Fichas de Alumnos.' });
        }

        const fichaFile = req.files.fichas[0];
        const termsFicha = parseTerms(req.body.terms, ['2c', 'final', 'definitiva']);
        const result = await processFichas({
            centralSource: req.files.centralizadora[0].buffer,
            fichasSource: fichaFile.buffer,
            terms: termsFicha,
            overwrite: req.body.overwrite !== 'false',
            minGrade: parseMinGrade(req.body.minGrade)
        });

        return respondWithResult(res, {
            tipo: 'FICHAS',
            result,
            originalName: decodeUploadName(fichaFile),
            prefix: 'COMPLETADAS',
            extra: { terms: termsFicha, minGrade: parseMinGrade(req.body.minGrade) }
        });
    } catch (err) {
        console.error('[Servidor] Error en /api/process-fichas:', err);
        return res.status(500).json({ error: err.message });
    }
});

// Descarga directa del archivo generado
app.get('/api/download/:id', (req, res) => {
    const item = generatedFiles.get(req.params.id);
    if (!item) {
        return res.status(404).send('El archivo ya no está disponible. Volvé a procesar.');
    }

    const safeAsciiName = item.fileName.replace(/[^\w.-]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safeAsciiName}"; filename*=UTF-8''${encodeURIComponent(item.fileName)}`);
    res.setHeader('Content-Length', item.buffer.length);
    res.end(item.buffer);
});

// Abrir el archivo generado en Excel / LibreOffice
app.all('/api/open-file', (req, res) => {
    const downloadId = req.body?.downloadId || req.query?.downloadId;
    const item = generatedFiles.get(downloadId);
    if (!item || !item.physicalPath || !fs.existsSync(item.physicalPath)) {
        return res.status(404).json({ error: 'No se encontró el archivo en el equipo. Usá "Descargar".' });
    }

    openPath(item.physicalPath, (err) => {
        if (err) return res.status(500).json({ error: `No se pudo abrir el archivo: ${err.message}` });
        return res.json({ success: true });
    });
});

// Abrir la carpeta de salida
app.all('/api/open-folder', (req, res) => {
    const downloadId = req.body?.downloadId || req.query?.downloadId;
    const item = generatedFiles.get(downloadId);
    const targetPath = item?.physicalPath || OUTPUT_DIR;

    if (item && fs.existsSync(targetPath)) {
        openPath(targetPath, () => {});
    } else if (fs.existsSync(OUTPUT_DIR)) {
        openPath(OUTPUT_DIR, () => {});
    }
    return res.json({ success: true, folder: OUTPUT_DIR });
});

function openPath(target, callback) {
    const platform = process.platform;
    let cmd;
    if (platform === 'win32') {
        cmd = path.extname(target).toLowerCase() === '.xlsx'
            ? `start "" "${target}"`
            : `explorer.exe /select,"${target}"`;
    } else if (platform === 'darwin') {
        cmd = `open "${target}"`;
    } else {
        cmd = `xdg-open "${target}"`;
    }
    exec(cmd, callback);
}

function openBrowser(url) {
    const platform = process.platform;
    let cmd;
    if (platform === 'win32') cmd = `start "" "${url}"`;
    else if (platform === 'darwin') cmd = `open "${url}"`;
    else cmd = `xdg-open "${url}"`;
    exec(cmd, () => {});
}

const START_PORT = Number(process.env.PORT) || 3000;
const MAX_PORT_ATTEMPTS = 25;

function startServer(port, attempt = 0) {
    const server = app.listen(port);

    server.on('listening', () => {
        const url = `http://localhost:${port}`;
        console.log('');
        console.log('========================================================================');
        console.log('   PLANILLAS, LIBRETAS Y FICHAS - E.E.T. Nro 24');
        console.log('========================================================================');
        console.log(` Aplicacion abierta en:  ${url}`);
        console.log(` Archivos generados en:  ${OUTPUT_DIR}`);
        console.log(' Para cerrar el programa: cerra esta ventana o presiona Ctrl + C.');
        console.log('========================================================================');
        console.log('');
        openBrowser(url);
    });

    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE' && attempt < MAX_PORT_ATTEMPTS) {
            console.warn(`[Aviso] El puerto ${port} está ocupado, probando ${port + 1}...`);
            startServer(port + 1, attempt + 1);
            return;
        }
        console.error(`[Error] No se pudo iniciar la aplicación: ${err.message}`);
        process.exitCode = 1;
    });
}

startServer(START_PORT);

process.on('SIGINT', () => {
    console.log('\nCerrando la aplicacion...');
    process.exit(0);
});
