// lib/matcher.js

function normalizeText(str) {
    if (!str) return '';
    return str
        .toString()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // Quita tildes
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeDNI(val) {
    if (!val) return '';
    return val.toString().replace(/[^0-9]/g, '');
}

function cleanSubjectName(raw) {
    if (!raw) return '';
    let s = raw.toString();
    s = s.replace(/asignatura\s*:/gi, '');
    s = s.replace(/asignatura\b/gi, '');
    s = s.replace(/profesor\s*:.*$/gi, '');
    s = s.replace(/f\s*\.?\s*a\s*\.?\s*t\s*\.?/gi, 'fat');
    s = s.replace(/[-_.:]/g, ' ');
    return s.trim();
}

/**
 * Empareja el nombre de la materia de una planilla individual con las columnas de la centralizadora.
 * @param {string} rawFileSubject - Nombre detectado en la planilla individual o en su nombre de archivo
 * @param {Object} centralSubjects - Diccionario { [colIndex]: "NOMBRE EN CENTRALIZADORA" }
 * @param {Object} customAliases - Diccionario opcional de alias definidos por el usuario
 * @returns {number|null} Índice de columna en la centralizadora (o null si no hay coincidencia)
 */
function matchSubjectToColumn(rawFileSubject, centralSubjects, customAliases = {}) {
    const normFile = normalizeText(cleanSubjectName(rawFileSubject));
    if (!normFile) return null;

    // Descartar explícitamente conceptos de asistencia / inasistencias escolares que NO son materias
    if (normFile.includes('inasistencia') || normFile.includes('justificada') || normFile.includes('injustificada') || normFile === 'asistencia') {
        return null;
    }

    // 1. Verificar alias personalizados primero
    for (const [aliasPattern, targetCentralName] of Object.entries(customAliases)) {
        const normAlias = normalizeText(aliasPattern);
        if (normFile === normAlias || normFile.includes(normAlias)) {
            for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
                if (normalizeText(centSub) === normalizeText(targetCentralName)) {
                    return Number(colIdx);
                }
            }
        }
    }

    // 2. Coincidencia exacta normalizada
    for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
        if (normFile === normalizeText(centSub)) {
            return Number(colIdx);
        }
    }

    // 3. Casos especiales y variantes comunes del nivel secundario técnico
    // Educación Física (Varones / Mujeres / Diferentes turnos)
    if (normFile.includes('educacion fisica') || normFile.includes('ed fisica') || normFile.includes('educ fisica')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('educacion fisica') || nc.includes('ed fisica')) return Number(colIdx);
        }
    }

    // Lengua Extranjera (Inglés / Alemán / Francés / etc.)
    if (normFile.includes('lengua extranjera') || normFile.includes('ingles') || normFile.includes('aleman')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('lengua extranjera') || nc.includes('idioma')) return Number(colIdx);
        }
    }

    // Matemática / Matemáticas Aplicadas
    if (normFile.includes('matematica') || normFile.includes('matematicas')) {
        // Si la materia es aplicada
        if (normFile.includes('aplicad')) {
            for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
                const nc = normalizeText(centSub);
                if (nc.includes('matematica') && nc.includes('aplicad')) return Number(colIdx);
            }
        }
        // Si no o como fallback
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('matematica')) return Number(colIdx);
        }
    }

    // FAT SW / FAT Software
    if (normFile.includes('fat') && (normFile.includes('sw') || normFile.includes('software'))) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('fat') && (nc.includes('sw') || nc.includes('software'))) return Number(colIdx);
        }
    }

    // FAT Comunicaciones
    if (normFile.includes('fat') && (normFile.includes('comunic') || normFile.includes('redes'))) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('fat') && (nc.includes('comunic') || nc.includes('redes'))) return Number(colIdx);
        }
    }

    // Aplicaciones en redes / Aplicaciones específicas en redes informáticas
    if (normFile.includes('redes informaticas') || (normFile.includes('aplic') && normFile.includes('redes'))) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('redes informaticas') || (nc.includes('aplic') && nc.includes('redes'))) return Number(colIdx);
        }
    }

    // Asistencia sobre aplicaciones específicas
    if (normFile.includes('asistencia') && !normFile.includes('inasistencia')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('asistencia')) return Number(colIdx);
        }
    }

    // Mantenimiento de software
    if (normFile.includes('mantenimiento')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('mantenimiento')) return Number(colIdx);
        }
    }

    // Conexión de redes extendidas
    if (normFile.includes('redes extendidas') || normFile.includes('conexion')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('redes extendidas') || nc.includes('conexion')) return Number(colIdx);
        }
    }

    // Adaptación al ambiente de trabajo
    if (normFile.includes('adaptacion') || normFile.includes('ambiente')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('adaptacion') || nc.includes('ambiente')) return Number(colIdx);
        }
    }

    // Autogestión del mundo económico
    if (normFile.includes('autogestion') || normFile.includes('economico')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('autogestion') || nc.includes('economico')) return Number(colIdx);
        }
    }

    // Gestión financiera y fuentes de financiamiento
    if (normFile.includes('financier') || normFile.includes('financiam') || normFile.includes('financ')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('financier') || nc.includes('financiam') || nc.includes('financ')) return Number(colIdx);
        }
    }

    // Gestión de clientes
    if (normFile.includes('clientes')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('clientes')) return Number(colIdx);
        }
    }

    // Operaciones de compras y ventas
    if (normFile.includes('compras') || normFile.includes('ventas') || (normFile.includes('comp') && normFile.includes('vtas'))) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('compras') || nc.includes('ventas') || (nc.includes('comp') && nc.includes('vtas'))) return Number(colIdx);
        }
    }

    // Técnica impositiva
    if (normFile.includes('impositiv')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('impositiv')) return Number(colIdx);
        }
    }

    // Estados contables
    if (normFile.includes('contables') || normFile.includes('estados cont')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('contables')) return Number(colIdx);
        }
    }

    // Comercio exterior
    if (normFile.includes('comercio exterior') || normFile.includes('comex')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('comercio exterior')) return Number(colIdx);
        }
    }

    // Lengua II / Lengua y Literatura
    if (normFile.includes('lengua ii') || normFile === 'lengua') {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc === 'lengua ii' || (nc.includes('lengua') && !nc.includes('extranjera'))) return Number(colIdx);
        }
    }

    // Instrumentación y control
    if (normFile.includes('instrumentacion')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('instrumentacion')) return Number(colIdx);
        }
    }

    // Integración / Contextualización
    if (normFile.includes('integracion')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('integracion')) return Number(colIdx);
        }
    }
    if (normFile.includes('contextualizacion')) {
        for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
            const nc = normalizeText(centSub);
            if (nc.includes('contextualizacion')) return Number(colIdx);
        }
    }

    // 4. Fallback de contención mutua
    for (const [colIdx, centSub] of Object.entries(centralSubjects)) {
        const normCent = normalizeText(centSub);
        if (normFile.length > 4 && normCent.length > 4) {
            if (normFile.includes(normCent) || normCent.includes(normFile)) {
                return Number(colIdx);
            }
        }
    }

    return null;
}

module.exports = {
    normalizeText,
    normalizeDNI,
    cleanSubjectName,
    matchSubjectToColumn
};
