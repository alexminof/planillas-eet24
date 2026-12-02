#!/usr/bin/env node
// cli.js - Interfaz de línea de comandos para Automatización de Planillas, Libretas y Fichas
const path = require('path');
const fs = require('fs');
const { processPlanillas } = require('./lib/processor');
const { processLibretas, processFichas } = require('./lib/libretas_fichas_processor');

const DEFAULT_MIN_GRADE = 6;

function printHelp() {
    console.log(`
========================================================================
   AUTOMATIZACIÓN DE PLANILLAS, LIBRETAS Y FICHAS (E.E.T.)
========================================================================

MODOS DE USO:

1. CARGAR NOTAS EN CENTRALIZADORA (modo por defecto):
  node cli.js --centralizadora <central.xlsx> --planillas <carpeta_materias> [opciones]

2. VOLCAR CENTRALIZADORA A LIBRETAS DE CALIFICACIONES:
  node cli.js --modo libretas --centralizadora <central.xlsx> --libreta <libretas.xlsx> -o <salida.xlsx>

3. VOLCAR CENTRALIZADORA A FICHAS DE ALUMNOS:
  node cli.js --modo fichas --centralizadora <central.xlsx> --ficha <fichas.xlsx> -o <salida.xlsx>

4. FLUJO COMPLETO:
  node cli.js --modo todo --centralizadora <central.xlsx> --planillas <carpeta> --libreta <libretas.xlsx> --ficha <fichas.xlsx>

PARÁMETROS:
  --modo, -m             Modo: centralizadora (default), libretas, fichas, todo
  --centralizadora, -c   Ruta al archivo Excel de la Planilla Centralizadora
  --planillas, -p        Ruta a la carpeta (o archivo) con las planillas de materias
  --libreta, -l          Ruta al archivo Excel de Libretas de Calificaciones
  --ficha, -f            Ruta al archivo Excel de Fichas de Alumnos
  --terminos, -t         Términos a actualizar separados por coma (ej: 2c,final,definitiva)
  --salida, -o           Ruta del archivo Excel generado
  --minima, -n           Nota mínima que se vuelca en libretas y fichas (default: ${DEFAULT_MIN_GRADE})
  --todas                Vuelca todas las notas, sin importar el valor
  --no-overwrite         No sobrescribir notas existentes (solo completar vacíos)
  --ayuda, -h            Muestra esta ayuda
`);
}

async function run() {
    const args = process.argv.slice(2);
    if (args.length === 0 || args.includes('-h') || args.includes('--ayuda') || args.includes('--help')) {
        printHelp();
        process.exit(0);
    }

    let mode = 'centralizadora';
    let centralizadoraPath = null;
    let planillasPath = null;
    let libretaPath = null;
    let fichaPath = null;
    let outputPath = null;
    let terms = null;
    let overwrite = true;
    let minGrade = DEFAULT_MIN_GRADE;

    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '-m' || arg === '--modo') {
            mode = String(args[++i] || '').toLowerCase();
        } else if (arg === '-c' || arg === '--centralizadora') {
            centralizadoraPath = args[++i];
        } else if (arg === '-p' || arg === '--planillas') {
            planillasPath = args[++i];
        } else if (arg === '-l' || arg === '--libreta') {
            libretaPath = args[++i];
        } else if (arg === '-f' || arg === '--ficha') {
            fichaPath = args[++i];
        } else if (arg === '-o' || arg === '--salida') {
            outputPath = args[++i];
        } else if (arg === '-t' || arg === '--terminos') {
            terms = String(args[++i] || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
        } else if (arg === '-n' || arg === '--minima') {
            const raw = String(args[++i] || '').replace(',', '.');
            const num = Number(raw);
            if (!Number.isFinite(num)) {
                console.error(`Error: la nota mínima "${raw}" no es un número válido.`);
                process.exit(1);
            }
            minGrade = num;
        } else if (arg === '--todas') {
            minGrade = null;
        } else if (arg === '--no-overwrite') {
            overwrite = false;
        }
    }

    if (!centralizadoraPath) {
        console.error('Error: especificá la ruta a la Centralizadora con --centralizadora o -c');
        process.exit(1);
    }

    const resolvedCentPath = path.resolve(centralizadoraPath);
    if (!fs.existsSync(resolvedCentPath)) {
        console.error(`Error: no se encontró el archivo Centralizadora: ${resolvedCentPath}`);
        process.exit(1);
    }

    const minLabel = minGrade === null ? 'todas las notas' : `notas mayores o iguales a ${minGrade}`;

    // 1. MODO LIBRETAS
    if (mode === 'libretas') {
        if (!libretaPath) {
            console.error('Error: especificá la plantilla de libretas con --libreta o -l');
            process.exit(1);
        }
        const resolvedLibPath = path.resolve(libretaPath);
        if (!fs.existsSync(resolvedLibPath)) {
            console.error(`Error: no se encontró el archivo de Libretas: ${resolvedLibPath}`);
            process.exit(1);
        }

        const out = outputPath || path.join(path.dirname(resolvedLibPath), `${path.basename(resolvedLibPath, path.extname(resolvedLibPath))}_COMPLETADAS${path.extname(resolvedLibPath)}`);
        const targetTerms = terms || ['2c', 'final', 'definitiva'];

        console.log(`\n========================================================================`);
        console.log(`   VOLCANDO NOTAS A LIBRETAS DE CALIFICACIONES`);
        console.log(`========================================================================`);
        console.log(`Centralizadora origen: ${path.basename(resolvedCentPath)}`);
        console.log(`Libretas destino: ${path.basename(resolvedLibPath)}`);
        console.log(`Términos a cargar: ${targetTerms.join(', ')}`);
        console.log(`Se cargan: ${minLabel}`);
        console.log(`Salida: ${out}\n`);

        const res = await processLibretas({
            centralSource: resolvedCentPath,
            libretasSource: resolvedLibPath,
            outputPath: out,
            terms: targetTerms,
            overwrite,
            minGrade
        });

        console.log(`OK - Libretas actualizadas`);
        console.log(`  Alumnos actualizados: ${res.report.alumnosActualizados} de ${res.report.totalHojas}`);
        console.log(`  Notas volcadas: ${res.report.totalNotasCargadas}`);
        console.log(`  Notas omitidas (${minGrade === null ? 'ninguna' : 'menores a ' + minGrade}): ${res.report.totalNotasOmitidas}`);
        console.log(`  Archivo generado: ${out}\n`);
        return;
    }

    // 2. MODO FICHAS
    if (mode === 'fichas') {
        if (!fichaPath) {
            console.error('Error: especificá la plantilla de fichas con --ficha o -f');
            process.exit(1);
        }
        const resolvedFichaPath = path.resolve(fichaPath);
        if (!fs.existsSync(resolvedFichaPath)) {
            console.error(`Error: no se encontró el archivo de Fichas: ${resolvedFichaPath}`);
            process.exit(1);
        }

        const out = outputPath || path.join(path.dirname(resolvedFichaPath), `${path.basename(resolvedFichaPath, path.extname(resolvedFichaPath))}_COMPLETADAS${path.extname(resolvedFichaPath)}`);
        const targetTerms = terms || ['2c', 'final', 'definitiva'];

        console.log(`\n========================================================================`);
        console.log(`   VOLCANDO NOTAS A FICHAS DE ALUMNOS`);
        console.log(`========================================================================`);
        console.log(`Centralizadora origen: ${path.basename(resolvedCentPath)}`);
        console.log(`Fichas destino: ${path.basename(resolvedFichaPath)}`);
        console.log(`Términos a cargar: ${targetTerms.join(', ')}`);
        console.log(`Se cargan: ${minLabel}`);
        console.log(`Salida: ${out}\n`);

        const res = await processFichas({
            centralSource: resolvedCentPath,
            fichasSource: resolvedFichaPath,
            outputPath: out,
            terms: targetTerms,
            overwrite,
            minGrade
        });

        console.log(`OK - Fichas actualizadas`);
        console.log(`  Alumnos actualizados: ${res.report.alumnosActualizados} de ${res.report.totalHojas}`);
        console.log(`  Notas volcadas: ${res.report.totalNotasCargadas}`);
        console.log(`  Notas omitidas (${minGrade === null ? 'ninguna' : 'menores a ' + minGrade}): ${res.report.totalNotasOmitidas}`);
        console.log(`  Archivo generado: ${out}\n`);
        return;
    }

    // 3. MODO CENTRALIZADORA O TODO
    if (!planillasPath) {
        console.error('Error: especificá la ruta a las planillas de materias con --planillas o -p');
        process.exit(1);
    }

    const resolvedPlanillasPath = path.resolve(planillasPath);
    const planillasFiles = [];

    if (fs.existsSync(resolvedPlanillasPath)) {
        const stat = fs.statSync(resolvedPlanillasPath);
        if (stat.isDirectory()) {
            for (const f of fs.readdirSync(resolvedPlanillasPath)) {
                if (f.endsWith('.xlsx') && !f.startsWith('~$')) {
                    planillasFiles.push({ name: f, source: path.join(resolvedPlanillasPath, f) });
                }
            }
        } else if (stat.isFile() && resolvedPlanillasPath.endsWith('.xlsx')) {
            planillasFiles.push({ name: path.basename(resolvedPlanillasPath), source: resolvedPlanillasPath });
        }
    } else {
        console.error(`Error: no se encontró la ruta de planillas: ${resolvedPlanillasPath}`);
        process.exit(1);
    }

    if (planillasFiles.length === 0) {
        console.error('Error: no se encontraron archivos .xlsx de materias en la ruta indicada.');
        process.exit(1);
    }

    const centOut = outputPath || path.join(path.dirname(resolvedCentPath), `${path.basename(resolvedCentPath, path.extname(resolvedCentPath))}_COMPLETADA${path.extname(resolvedCentPath)}`);
    const targetTerms = terms || ['1c', '2c', 'final', 'definitiva'];

    console.log(`\n========================================================================`);
    console.log(`   PASO 1: CARGANDO PLANILLAS EN CENTRALIZADORA`);
    console.log(`========================================================================`);
    console.log(`Centralizadora: ${path.basename(resolvedCentPath)}`);
    console.log(`Planillas de materias: ${planillasFiles.length}`);
    console.log(`Términos a actualizar: ${targetTerms.join(', ')}`);
    console.log(`Salida Centralizadora: ${centOut}\n`);

    const resultCent = await processPlanillas({
        centralizadoraSource: resolvedCentPath,
        planillasSources: planillasFiles,
        terms: targetTerms,
        overwrite,
        outputPath: centOut
    });

    console.log(`OK - Centralizadora actualizada: ${resultCent.report.totalPlanillasProcesadas} materias, ${resultCent.report.totalNotasCargadas} notas.`);

    if (mode === 'todo') {
        if (libretaPath && fs.existsSync(path.resolve(libretaPath))) {
            const resLibPath = path.resolve(libretaPath);
            const libOut = path.join(path.dirname(resLibPath), `${path.basename(resLibPath, path.extname(resLibPath))}_COMPLETADAS${path.extname(resLibPath)}`);
            console.log(`\n--- PASO 2: VOLCANDO A LIBRETAS (${minLabel}) ---`);
            const resLib = await processLibretas({
                centralSource: centOut,
                libretasSource: resLibPath,
                outputPath: libOut,
                terms: ['2c', 'final', 'definitiva'],
                overwrite,
                minGrade
            });
            console.log(`OK - Libretas: ${resLib.report.alumnosActualizados} alumnos, ${resLib.report.totalNotasCargadas} notas volcadas, ${resLib.report.totalNotasOmitidas} omitidas.`);
        }

        if (fichaPath && fs.existsSync(path.resolve(fichaPath))) {
            const resFichaPath = path.resolve(fichaPath);
            const fichaOut = path.join(path.dirname(resFichaPath), `${path.basename(resFichaPath, path.extname(resFichaPath))}_COMPLETADAS${path.extname(resFichaPath)}`);
            console.log(`\n--- PASO 3: VOLCANDO A FICHAS (${minLabel}) ---`);
            const resFicha = await processFichas({
                centralSource: centOut,
                fichasSource: resFichaPath,
                outputPath: fichaOut,
                terms: ['2c', 'final', 'definitiva'],
                overwrite,
                minGrade
            });
            console.log(`OK - Fichas: ${resFicha.report.alumnosActualizados} alumnos, ${resFicha.report.totalNotasCargadas} notas volcadas, ${resFicha.report.totalNotasOmitidas} omitidas.`);
        }
    }

    console.log(`\nPROCESO FINALIZADO CON ÉXITO\n`);
}

run().catch(err => {
    console.error('ERROR CRÍTICO:', err.message);
    process.exit(1);
});
