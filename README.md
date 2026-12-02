# Planillas, Libretas y Fichas — E.E.T. N° 24

Programa portable para docentes: carga notas desde las planillas de cada materia
a la **Centralizadora**, y desde ahí a las **Libretas de Calificaciones** y a las
**Fichas de Alumnos**, sin perder formatos, bordes ni fórmulas del Excel original.

---

## Qué hace

| Paso | Desde | Hacia | Resultado |
|------|-------|-------|-----------|
| 1 | Planillas de cada materia | Centralizadora | Todas las notas reunidas por curso |
| 2 | Centralizadora | Libretas (una hoja por alumno) | Fila 12 (2º cuat.), 13 (Final), 17 (Definitiva) |
| 3 | Centralizadora | Fichas (una hoja por alumno) | Columna J (2º cuat.), K (Final), U (Definitiva) |

Cada alumno se identifica por **DNI** (y, como respaldo, por apellido y nombre).
Las notas se buscan por **materia**, con reglas de coincidencia tolerantes a
tildes, mayúsculas y nombres parecidos.

### Regla de notas aprobadas (lo más importante)

En Libretas y Fichas se cargan **solo las notas iguales o mayores a 6**.
Las notas menores a 6 **no se escriben**: la celda queda como estaba (normalmente
vacía), y el programa informa cuántas notas omitió.

- El mínimo es configurable en cada pestaña (por defecto **6**).
- Se puede desmarcar la opción *"Cargar solo notas aprobadas"* para volcar todas.
- Las notas que no son números (por ejemplo `A`, `S/D`, `-`) tampoco se cargan
  cuando el filtro está activo.
- La Centralizadora **no** filtra: ahí conviene tener el registro completo.

---

## Uso (versión portable)

1. Copiá `Planillas.exe` a una carpeta, pendrive o al escritorio.
2. Doble clic en `Planillas.exe`.
3. Se abre la aplicación en el navegador (si el puerto 3000 está ocupado, prueba
   automáticamente el 3001, 3002, etc.).
4. Elegí la pestaña, arrastrá los archivos y presioná el botón de ejecutar.
5. El archivo resultante se guarda en **`ARCHIVOS_COMPLETADOS`**, al lado del `.exe`.
6. Para cerrar: cerrá la ventana negra o `Ctrl + C`.

No requiere instalar Node ni nada más. Funciona sin internet.

---

## Uso desde el código (desarrollo)

```bash
npm install
npm start          # servidor web en http://localhost:3000
npm test           # tests del filtro de notas y del volcado
npm run build      # genera dist/Planillas.exe
```

Con Node instalado también se puede lanzar el servidor sin empaquetar
(`Iniciar-desarrollo.bat`) o usar la línea de comandos:

```bash
# Planillas de materias -> Centralizadora
node src/cli.js -c "Centralizadora.xlsx" -p "carpeta_materias"

# Centralizadora -> Libretas (solo notas >= 6)
node src/cli.js --modo libretas -c "Centralizadora.xlsx" -l "Libretas.xlsx" -o "Libretas_COMPLETADAS.xlsx"

# Centralizadora -> Fichas, con otro mínimo (por ejemplo 7)
node src/cli.js --modo fichas -c "Centralizadora.xlsx" -f "Fichas.xlsx" -n 7

# Volcar todas las notas, sin filtro
node src/cli.js --modo fichas -c "Centralizadora.xlsx" -f "Fichas.xlsx" --todas
```

`node src/cli.js --ayuda` lista todos los parámetros.

---

## Estructura del proyecto

```
planillas-eet24/
├── src/
│   ├── server.js                        Servidor web (Express)
│   ├── cli.js                           Línea de comandos
│   ├── lib/
│   │   ├── processor.js                 Planillas -> Centralizadora
│   │   ├── libretas_fichas_processor.js Centralizadora -> Libretas / Fichas
│   │   └── matcher.js                   Normalización y emparejado de materias
│   └── public/                          Interfaz web (HTML/CSS/JS, sin CDN)
├── tests/                               Tests del filtro de notas
├── tools/build-portable.js              Generador del .exe portable
└── dist/                                Planillas.exe + LEEME.txt
```

## Problemas frecuentes

- **"El archivo ya no está disponible"** al descargar: se venció la copia en
  memoria (1 hora). Volvé a procesar; el archivo igual quedó en `ARCHIVOS_COMPLETADOS`.
- **Una materia no se cargó**: revisá que el nombre en la planilla del profesor se
  parezca al de la Centralizadora. El detalle de la ejecución muestra qué materia
  no se pudo emparejar.
- **Windows SmartScreen**: al ser un `.exe` sin firma digital, la primera vez puede
  pedir confirmación ("Más información" -> "Ejecutar de todas formas").
- **Se abrió en otro puerto**: mirá la URL que muestra la ventana negra.
- **El archivo nuevo aparece vacío o como el anterior, y hay dos archivos con
  "(2)"**: tenías el resultado anterior abierto en Excel, que bloquea el archivo.
  El programa no pisa un archivo abierto: guarda el nuevo con un nombre numerado y
  te avisa en pantalla. Cerrá Excel y volvé a procesar si querés el mismo nombre.
  Para diagnosticar, la ventana negra imprime cuántas notas se volcaron y en qué hoja.
- **Quiero saber exactamente qué pasó en la última ejecución**: abrí
  `ARCHIVOS_COMPLETADOS\ultima-ejecucion.txt`. Ahí queda registrada la fecha, si
  corriste el `.exe` o el modo desarrollo, las hojas pedidas, las hojas que tiene
  tu Centralizadora, cuántas planillas recibió el servidor, qué materia se detectó
  en cada una y cuántas notas se escribieron por hoja. Se sobrescribe en cada
  ejecución, así que copialo antes de volver a procesar si necesitás guardarlo.

## Notas técnicas

- Motor de Excel: `exceljs` (preserva estilos, fórmulas y nombres de hojas).
- El `.exe` se arma con `@yao-pkg/pkg` (Node 22 embebido). El script de build
  ajusta un `package.json` de una dependencia (`async-function`) para que pkg pueda
  empaquetarla; ver comentarios en `tools/build-portable.js`.
- Los archivos se procesan en memoria; la carpeta de salida se crea junto al
  ejecutable (o junto al proyecto si se corre con Node).
