// src/lib/central_warnings.js
// Avisos para el docente sobre las hojas de la Centralizadora.
//
// El caso típico: se suben las planillas del 1º cuatrimestre y las hojas de
// 2º Cuatrimestre, Final y Definitiva quedan vacías. Antes eso se veía como una
// tabla de ceros sin explicación. Ahora dice cuántas planillas traen notas de
// esa hoja y sugiere revisar el período.

const TERM_LABELS = {
    '1c': '1º Cuatrimestre',
    '2c': '2º Cuatrimestre',
    'final': 'Calificación Final',
    'definitiva': 'Calificación Definitiva'
};

function termLabel(term) {
    return TERM_LABELS[term] || term;
}

/**
 * @returns {Array<{ tipo: string, mensaje: string }>}
 */
function buildTermWarnings(terms, report = {}) {
    const avisos = [];
    const notasPorTermino = report.notasPorTermino || {};
    // Si no se volcó nada, la advertencia global SIN_NOTAS ya lo explica.
    if (!report.totalNotasCargadas) return avisos;

    const totalPlanillas = report.planillasConNotas || 0;
    const porTermino = report.planillasConNotasPorTermino || {};

    for (const term of terms) {
        const notas = Number(notasPorTermino[term] || 0);
        const planillasCon = Number(porTermino[term] || 0);
        const etiqueta = termLabel(term);

        if (notas === 0) {
            avisos.push({
                tipo: 'HOJA_SIN_NOTAS',
                mensaje: `La hoja "${etiqueta}" quedó sin notas: ninguna de las planillas cargadas tiene calificaciones de ese período (o la hoja no existe en la Centralizadora). Si esperabas completarla, revisá que estés subiendo las planillas de ese período.`
            });
            continue;
        }

        if (totalPlanillas > 0 && planillasCon < totalPlanillas / 2) {
            avisos.push({
                tipo: 'TERMINO_CASI_SIN_NOTAS',
                mensaje: `La hoja "${etiqueta}" recibió ${notas} notas, pero solo ${planillasCon} de ${totalPlanillas} planillas traen calificaciones de ese período. Si esperabas completarla, revisá que estés subiendo las planillas de ese período.`
            });
        }
    }

    return avisos;
}

module.exports = { buildTermWarnings, termLabel, TERM_LABELS };
