// tools/build-portable.js
// Genera dist/Planillas.exe: un único ejecutable portable de Windows.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ENTRY = path.join(ROOT, 'src', 'server.js');
const OUTPUT = path.join(DIST, 'Planillas.exe');

if (!fs.existsSync(DIST)) fs.mkdirSync(DIST, { recursive: true });

/**
 * pkg empaqueta el código CommonJS resuelto estáticamente, pero el resolver de
 * Node 22 dentro del .exe todavía lee los `exports` de cada paquete. Algunos
 * paquetes (async-function y similares) exponen una condición "module-sync"
 * que apunta a un .mjs que pkg no puede incluir. Quitando esa condición el
 * resolver usa "default" (el .js que sí está empaquetado). El comportamiento
 * es equivalente: ambos archivos exportan la misma función.
 */
function dropModuleSyncExports(dir, depth = 0, patched = []) {
    if (depth > 4 || !fs.existsSync(dir)) return patched;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const full = path.join(dir, entry.name);
        if (entry.name === 'node_modules') {
            dropModuleSyncExports(full, depth, patched);
            continue;
        }
        // Paquetes conocidos que exponen condiciones "module-sync"/"import"
        // hacia archivos .mjs que pkg no puede empaquetar.
        const pkgFile = path.join(full, 'package.json');
        if (fs.existsSync(pkgFile) && UNPACKABLE_EXPORTS.has(entry.name)) patchFile(pkgFile, patched);
        dropModuleSyncExports(full, depth + 1, patched);
    }
    return patched;
}

const UNPACKABLE_EXPORTS = new Set(['async-function', 'generator-function']);

function patchFile(pkgFile, patched) {
    let raw;
    try {
        raw = fs.readFileSync(pkgFile, 'utf8');
    } catch {
        return;
    }
    const pkg = JSON.parse(raw);
    if (!pkg.exports) return;
    // Se elimina el mapa de exports: el resolver cae en "main", que pkg sí
    // empaquetó. Las condiciones "module-sync"/"import" apuntaban a .mjs que
    // pkg no incluye en el snapshot.
    delete pkg.exports;
    fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2), 'utf8');
    patched.push(path.relative(path.join(ROOT, 'node_modules'), pkgFile));
}

const patched = dropModuleSyncExports(path.join(ROOT, 'node_modules'));
if (patched.length > 0) {
    console.log(`Ajustados ${patched.length} paquete(s) para el empaquetado: ${patched.join(', ')}`);
}

console.log('Compilando ejecutable portable con pkg...');
console.log(`  Entrada : ${path.relative(ROOT, ENTRY)}`);
console.log(`  Salida  : ${path.relative(ROOT, OUTPUT)}`);

const build = spawnSync(
    'npx pkg src/server.js --config package.json --targets node22-win-x64 --output "' + OUTPUT + '" --compress GZip',
    { cwd: ROOT, encoding: 'utf8', shell: true }
);

if (build.stdout) process.stdout.write(build.stdout);
if (build.stderr) process.stderr.write(build.stderr);

if (build.status !== 0) {
    console.error('\nLa compilación falló. Revisá la salida anterior.');
    process.exit(build.status || 1);
}

const readmeSrc = path.join(ROOT, 'README.md');
if (fs.existsSync(readmeSrc)) fs.copyFileSync(readmeSrc, path.join(DIST, 'README.md'));

const guia = [
    'PLANILLAS, LIBRETAS Y FICHAS - E.E.T. N° 24',
    '==========================================',
    '',
    '1) Copiá Planillas.exe a la carpeta que quieras (pendrive, escritorio, etc).',
    '2) Hacé doble clic en Planillas.exe.',
    '3) Se abre sola la aplicación en el navegador.',
    '4) Los archivos generados se guardan en la carpeta ARCHIVOS_COMPLETADOS,',
    '   al lado del .exe.',
    '5) Para cerrar el programa, cerrá la ventana negra o presioná Ctrl + C.',
    '',
    'No necesita instalar Node ni nada más. Funciona sin internet.',
    ''
].join('\r\n');
fs.writeFileSync(path.join(DIST, 'LEEME.txt'), guia, 'utf8');

const sizeMb = (fs.statSync(OUTPUT).size / (1024 * 1024)).toFixed(1);
console.log(`\nListo: dist/Planillas.exe (${sizeMb} MB)`);
