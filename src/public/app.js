// public/app.js - Lógica del Cliente Web

document.addEventListener('DOMContentLoaded', () => {
    // --- Pestañas ---
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabPanels = document.querySelectorAll('.tab-panel');

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');

            tabBtns.forEach(b => b.classList.remove('active'));
            tabPanels.forEach(p => p.classList.remove('active'));

            btn.classList.add('active');
            document.getElementById(tabId).classList.add('active');
        });
    });

    // ==========================================
    // 1. PESTAÑA CENTRALIZADORA
    // ==========================================
    let fileCent = null;
    let filesPlanillas = [];

    setupDropzone('dropCentral', 'fileCentral', 'previewCentral', '📋', 'Centralizadora (.xlsx)', f => { fileCent = f; });
    
    const dropPlanillas = document.getElementById('dropPlanillas');
    const filePlanillas = document.getElementById('filePlanillas');
    const previewPlanillas = document.getElementById('previewPlanillas');
    const countPlanillasBar = document.getElementById('countPlanillasBar');
    const countPlanillasText = document.getElementById('countPlanillasText');
    const btnClearPlanillas = document.getElementById('btnClearPlanillas');

    dropPlanillas.addEventListener('click', () => filePlanillas.click());
    filePlanillas.addEventListener('change', (e) => {
        if (e.target.files) addPlanillas(Array.from(e.target.files));
    });
    setupDragDrop(dropPlanillas, addPlanillas);

    btnClearPlanillas.addEventListener('click', (e) => {
        e.stopPropagation();
        filesPlanillas = [];
        filePlanillas.value = '';
        renderPlanillasUI();
    });

    function addPlanillas(files) {
        for (const f of files) {
            if (f.name.endsWith('.xlsx') && !filesPlanillas.some(x => x.name === f.name)) {
                filesPlanillas.push(f);
            }
        }
        renderPlanillasUI();
    }

    function renderPlanillasUI() {
        if (filesPlanillas.length === 0) {
            previewPlanillas.innerHTML = `
                <div class="dropzone-icon">📁</div>
                <div class="dropzone-title">Arrastre aquí los <strong>Excel de materias</strong></div>
                <div class="dropzone-sub">Puede seleccionar varios archivos a la vez</div>
            `;
            countPlanillasBar.style.display = 'none';
        } else {
            previewPlanillas.innerHTML = `
                <div class="dropzone-file-selected">
                    <span style="font-size: 28px;">📚</span>
                    <div>
                        <div><strong>${filesPlanillas.length} planillas seleccionadas</strong></div>
                        <div style="font-size:12px; color:#64748b;">Haga clic para agregar más</div>
                    </div>
                </div>
            `;
            countPlanillasBar.style.display = 'flex';
            countPlanillasText.textContent = `${filesPlanillas.length} archivos de materias listos`;
        }
    }

    document.getElementById('formCentralizadora').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!fileCent) return alert('Por favor seleccione la Planilla Centralizadora.');
        if (filesPlanillas.length === 0) return alert('Por favor seleccione al menos una planilla de materia.');

        const terms = Array.from(document.querySelectorAll('input[name="termCent"]:checked')).map(cb => cb.value);
        if (terms.length === 0) return alert('Seleccione al menos un término para completar.');

        const overwrite = document.querySelector('input[name="overwriteCent"]:checked').value === 'true';

        const fd = new FormData();
        fd.append('centralizadora', fileCent);
        for (const f of filesPlanillas) fd.append('planillas', f);
        fd.append('terms', JSON.stringify(terms));
        fd.append('overwrite', overwrite);

        await submitEndpoint('/api/process', fd, 'Centralizadora Actualizada');
    });

    // ==========================================
    // 2. PESTAÑA LIBRETAS
    // ==========================================
    let fileCentLib = null;
    let fileLibreta = null;

    setupDropzone('dropCentralLib', 'fileCentralLib', 'previewCentralLib', '📋', 'Centralizadora (.xlsx)', f => { fileCentLib = f; });
    setupDropzone('dropLibreta', 'fileLibreta', 'previewLibreta', '📕', 'Libretas (.xlsx)', f => { fileLibreta = f; });
    bindMinGradeCheckbox('minGradeLibCheck', 'minGradeLib');

    document.getElementById('formLibretas').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!fileCentLib) return alert('Por favor seleccione la Centralizadora con las notas.');
        if (!fileLibreta) return alert('Por favor seleccione el archivo de Libretas de Calificaciones.');

        const terms = Array.from(document.querySelectorAll('input[name="termLib"]:checked')).map(cb => cb.value);
        if (terms.length === 0) return alert('Seleccione al menos una fila de calificación para completar.');

        const minGrade = readMinGrade('minGradeLibCheck', 'minGradeLib');
        if (minGrade === null) return;

        const fd = new FormData();
        fd.append('centralizadora', fileCentLib);
        fd.append('libretas', fileLibreta);
        fd.append('terms', JSON.stringify(terms));
        fd.append('overwrite', true);
        fd.append('minGrade', minGrade);

        await submitEndpoint('/api/process-libretas', fd, 'Libretas de Calificaciones Completadas');
    });

    // ==========================================
    // 3. PESTAÑA FICHAS
    // ==========================================
    let fileCentFicha = null;
    let fileFicha = null;

    setupDropzone('dropCentralFicha', 'fileCentralFicha', 'previewCentralFicha', '📋', 'Centralizadora (.xlsx)', f => { fileCentFicha = f; });
    setupDropzone('dropFicha', 'fileFicha', 'previewFicha', '📄', 'Fichas de Alumnos (.xlsx)', f => { fileFicha = f; });
    bindMinGradeCheckbox('minGradeFichaCheck', 'minGradeFicha');

    document.getElementById('formFichas').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!fileCentFicha) return alert('Por favor seleccione la Centralizadora con las notas.');
        if (!fileFicha) return alert('Por favor seleccione el archivo de Fichas de Alumnos.');

        const terms = Array.from(document.querySelectorAll('input[name="termFicha"]:checked')).map(cb => cb.value);
        if (terms.length === 0) return alert('Seleccione al menos una columna de calificación para completar.');

        const minGrade = readMinGrade('minGradeFichaCheck', 'minGradeFicha');
        if (minGrade === null) return;

        const fd = new FormData();
        fd.append('centralizadora', fileCentFicha);
        fd.append('fichas', fileFicha);
        fd.append('terms', JSON.stringify(terms));
        fd.append('overwrite', true);
        fd.append('minGrade', minGrade);

        await submitEndpoint('/api/process-fichas', fd, 'Fichas de Alumnos Completadas');
    });

    // ==========================================
    // FILTRO DE NOTAS MÍNIMAS
    // ==========================================
    function bindMinGradeCheckbox(checkId, inputId) {
        const check = document.getElementById(checkId);
        const input = document.getElementById(inputId);
        const sync = () => { input.disabled = !check.checked; };
        check.addEventListener('change', sync);
        sync();
    }

    // Devuelve '' cuando no se aplica filtro (se cargan todas las notas) y null si el valor es inválido.
    function readMinGrade(checkId, inputId) {
        const check = document.getElementById(checkId);
        const input = document.getElementById(inputId);
        if (!check.checked) return '';
        const raw = (input.value || '').trim().replace(',', '.');
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0 || num > 10) {
            alert('La nota mínima debe ser un número entre 0 y 10.');
            return null;
        }
        return String(num);
    }

    // ==========================================
    // FUNCIONES COMUNES
    // ==========================================
    function setupDropzone(dropId, inputId, previewId, icon, label, onSelected) {
        const dropEl = document.getElementById(dropId);
        const inputEl = document.getElementById(inputId);
        const previewEl = document.getElementById(previewId);

        dropEl.addEventListener('click', () => inputEl.click());
        inputEl.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) {
                const f = e.target.files[0];
                onSelected(f);
                previewEl.innerHTML = `
                    <div class="dropzone-file-selected">
                        <span style="font-size: 28px;">${icon}</span>
                        <div>
                            <div><strong>${escapeHtml(f.name)}</strong></div>
                            <div style="font-size:12px; color:#64748b;">${(f.size / 1024).toFixed(1)} KB &bull; Clic para cambiar</div>
                        </div>
                    </div>
                `;
            }
        });
        setupDragDrop(dropEl, files => {
            if (files.length > 0) {
                const f = files[0];
                onSelected(f);
                previewEl.innerHTML = `
                    <div class="dropzone-file-selected">
                        <span style="font-size: 28px;">${icon}</span>
                        <div>
                            <div><strong>${escapeHtml(f.name)}</strong></div>
                            <div style="font-size:12px; color:#64748b;">${(f.size / 1024).toFixed(1)} KB &bull; Clic para cambiar</div>
                        </div>
                    </div>
                `;
            }
        });
    }

    function setupDragDrop(el, onDrop) {
        ['dragenter', 'dragover'].forEach(name => {
            el.addEventListener(name, (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('dragover'); });
        });
        ['dragleave', 'drop'].forEach(name => {
            el.addEventListener(name, (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('dragover'); });
        });
        el.addEventListener('drop', (e) => {
            if (e.dataTransfer && e.dataTransfer.files) onDrop(Array.from(e.dataTransfer.files));
        });
    }

    async function submitEndpoint(url, formData, successTitle) {
        showLoading(true);
        try {
            const resp = await fetch(url, { method: 'POST', body: formData });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ocurrió un error al procesar');
            renderResults(data, successTitle);
        } catch (err) {
            alert(`Error: ${err.message}`);
        } finally {
            showLoading(false);
        }
    }

    function showLoading(show) {
        document.getElementById('loadingSection').style.display = show ? 'block' : 'none';
        document.getElementById('resultsSection').style.display = 'none';
    }

    let currentDownloadId = null;
    let currentDownloadFileName = null;
    let currentPhysicalPath = null;

    document.getElementById('btnDownload').addEventListener('click', async () => {
        if (!currentDownloadId) return;
        try {
            const resp = await fetch(`/api/download/${currentDownloadId}`);
            if (!resp.ok) throw new Error('Error al descargar el archivo.');
            const blob = await resp.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = currentDownloadFileName || 'Planilla.xlsx';
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                window.URL.revokeObjectURL(url);
                a.remove();
            }, 1000);
        } catch (e) {
            alert(`No se pudo descargar directamente: ${e.message}. Puede abrirlo con el botón "Abrir directamente en Excel" o "Abrir Carpeta".`);
        }
    });

    document.getElementById('btnOpenExcel').addEventListener('click', async () => {
        if (!currentDownloadId) return;
        try {
            const resp = await fetch('/api/open-file', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ downloadId: currentDownloadId })
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error);
        } catch (e) {
            alert(`Aviso: ${e.message}`);
        }
    });

    document.getElementById('btnOpenFolder').addEventListener('click', async () => {
        try {
            await fetch('/api/open-folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ downloadId: currentDownloadId })
            });
        } catch (e) {
            alert(`Aviso: ${e.message}`);
        }
    });

    function renderResults(data, title) {
        const { report, downloadId, downloadFileName, physicalPath, tipo } = data;
        const resultsSection = document.getElementById('resultsSection');

        currentDownloadId = downloadId;
        currentDownloadFileName = downloadFileName;
        currentPhysicalPath = physicalPath;

        document.getElementById('resultsTitle').textContent = `¡${title} finalizada con éxito!`;
        document.getElementById('btnDownloadText').textContent = `Descargar ${downloadFileName}`;
        document.getElementById('lblPhysicalPath').textContent =
            physicalPath || `Carpeta ${data.outputDir || 'ARCHIVOS_COMPLETADOS'} (usá "Descargar")`;

        const thead = document.getElementById('resultsTableHead');
        const tbody = document.getElementById('resultsTableBody');
        tbody.innerHTML = '';

        const omitidasCard = document.getElementById('metricOmitidasCard');

        if (tipo === 'LIBRETAS' || tipo === 'FICHAS') {
            document.getElementById('metric1Label').textContent = 'Hojas del Archivo';
            document.getElementById('metric1').textContent = report.totalHojas;
            document.getElementById('metric2Label').textContent = 'Alumnos Actualizados';
            document.getElementById('metric2').textContent = report.alumnosActualizados;
            document.getElementById('metric3Label').textContent = 'Notas Volcadas';
            document.getElementById('metric3').textContent = report.totalNotasCargadas;
            document.getElementById('metric4').textContent = `${(report.durationMs / 1000).toFixed(2)}s`;

            if (report.minimaAplicada !== null && report.minimaAplicada !== undefined) {
                omitidasCard.style.display = 'block';
                document.getElementById('metric5').textContent = report.totalNotasOmitidas || 0;
                document.querySelector('#metricOmitidasCard .metric-label').textContent =
                    `Notas no cargadas (menores a ${report.minimaAplicada})`;
            } else {
                omitidasCard.style.display = 'none';
            }

            document.getElementById('resultsTableTitle').textContent = `Detalle de Hojas de Alumnos en ${tipo}`;
            thead.innerHTML = `
                <tr>
                    <th>Hoja</th>
                    <th>Apellido y Nombre</th>
                    <th>DNI</th>
                    <th>Notas Volcadas</th>
                    <th>No Cargadas</th>
                    <th>Estado</th>
                </tr>
            `;

            for (const item of (report.detalleAlumnos || [])) {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${escapeHtml(item.hoja)}</strong></td>
                    <td>${escapeHtml(item.nombre)}</td>
                    <td>${escapeHtml(item.dni)}</td>
                    <td><strong>${item.notasCargadas}</strong> notas</td>
                    <td>${item.notasOmitidas || 0}</td>
                    <td><span class="badge badge-success">Actualizado</span></td>
                `;
                tbody.appendChild(tr);
            }
        } else {
            omitidasCard.style.display = 'none';
            // CENTRALIZADORA
            document.getElementById('metric1Label').textContent = 'Materias Procesadas';
            document.getElementById('metric1').textContent = `${report.totalPlanillasProcesadas} / ${report.planillasResultados.length}`;
            document.getElementById('metric2Label').textContent = 'Alumnos Impactados';
            document.getElementById('metric2').textContent = report.totalAlumnosImpactados;
            document.getElementById('metric3Label').textContent = 'Notas Volcadas';
            document.getElementById('metric3').textContent = report.totalNotasCargadas;
            document.getElementById('metric4').textContent = `${(report.durationMs / 1000).toFixed(2)}s`;

            document.getElementById('resultsTableTitle').textContent = 'Detalle de Materias Cargadas en Centralizadora';
            thead.innerHTML = `
                <tr>
                    <th>Archivo Origen</th>
                    <th>Asignatura Detectada</th>
                    <th>Columna Centralizadora</th>
                    <th>Alumnos</th>
                    <th>1º C</th>
                    <th>2º C</th>
                    <th>Final</th>
                    <th>Def.</th>
                    <th>Estado</th>
                </tr>
            `;

            for (const item of (report.planillasResultados || [])) {
                const tr = document.createElement('tr');
                let badgeClass = item.status === 'OK' ? 'badge-success' : 'badge-warning';
                let badgeText = item.status === 'OK' ? 'Completado' : 'No Coincide';

                tr.innerHTML = `
                    <td><strong>${escapeHtml(item.fileName)}</strong></td>
                    <td>${escapeHtml(item.detectedSubject || '-')}</td>
                    <td><strong>${escapeHtml(item.matchedSubject || '-')}</strong></td>
                    <td>${item.alumnosEncontrados}</td>
                    <td>${item.notasCargadas ? item.notasCargadas['1c'] : 0}</td>
                    <td>${item.notasCargadas ? item.notasCargadas['2c'] : 0}</td>
                    <td>${item.notasCargadas ? item.notasCargadas['final'] : 0}</td>
                    <td>${item.notasCargadas ? item.notasCargadas['definitiva'] : 0}</td>
                    <td><span class="badge ${badgeClass}">${badgeText}</span></td>
                `;
                tbody.appendChild(tr);
            }
        }

        // Advertencias
        const warningsCard = document.getElementById('warningsCard');
        const warningsList = document.getElementById('warningsList');
        const warningsCount = document.getElementById('warningsCount');

        if (report.advertencias && report.advertencias.length > 0) {
            warningsCount.textContent = report.advertencias.length;
            warningsList.innerHTML = '';
            for (const adv of report.advertencias) {
                const li = document.createElement('li');
                li.innerHTML = `<strong>[${escapeHtml(adv.tipo)}]</strong> ${escapeHtml(adv.mensaje)}`;
                warningsList.appendChild(li);
            }
            warningsCard.style.display = 'block';
        } else {
            warningsCard.style.display = 'none';
        }

        resultsSection.style.display = 'flex';
        resultsSection.scrollIntoView({ behavior: 'smooth' });
    }

    function escapeHtml(str) {
        if (!str) return '';
        return str.toString().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
});
