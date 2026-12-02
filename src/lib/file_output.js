// src/lib/file_output.js
// Escritura del archivo generado con respaldo de nombre.
//
// Motivo: el docente suele dejar abierto en Excel el resultado anterior. En
// Windows eso bloquea el archivo y la escritura falla. Antes se reportaba
// éxito igual y el archivo del disco quedaba viejo (el docente veía las hojas
// "vacías"). Ahora, si el nombre está tomado o bloqueado, se guarda con un
// nombre numerado y se informa.

const fs = require('fs');
const path = require('path');

const MAX_ATTEMPTS = 20;
const RETRYABLE_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'EISDIR', 'EEXIST', 'ENOTEMPTY']);

function isRetryable(err) {
    return Boolean(err && RETRYABLE_CODES.has(err.code));
}

function buildCandidateName(baseName, ext, attempt) {
    if (attempt === 1) return `${baseName}${ext}`;
    return `${baseName} (${attempt})${ext}`;
}

/**
 * Escribe `buffer` en `dir` con el nombre pedido. Si el destino no se puede
 * escribir (archivo abierto en Excel, sin permisos, nombre ocupado por una
 * carpeta), prueba con "nombre (2).xlsx", "nombre (3).xlsx", etc.
 *
 * @returns {{ physicalPath: string|null, fileName: string, renamed: boolean, error: Error|null }}
 */
function writeFileWithFallback(dir, fileName, buffer) {
    const ext = path.extname(fileName) || '.xlsx';
    const baseName = path.basename(fileName, ext);
    let lastError = null;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const candidateName = buildCandidateName(baseName, ext, attempt);
        const candidatePath = path.join(dir, candidateName);
        try {
            fs.writeFileSync(candidatePath, buffer);
            return {
                physicalPath: candidatePath,
                fileName: candidateName,
                renamed: attempt > 1,
                error: null
            };
        } catch (err) {
            lastError = err;
            if (!isRetryable(err)) break;
        }
    }

    return { physicalPath: null, fileName, renamed: false, error: lastError };
}

module.exports = { writeFileWithFallback };
