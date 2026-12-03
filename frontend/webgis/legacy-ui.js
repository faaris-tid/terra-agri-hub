// TDAHUB WebGIS - logika UI (diambil dari prototipe). Semua akses peta lewat window.engine (src/main.ts).
        // --- 1. APPLICATION STATE ---
        const state = {
            activeTool: 'pan',
            selectMode: 'select-rect',
            snappingEnabled: true,
            snapTypes: {
                point: true,
                end: true,
                vertex: true,
                edge: false
            },
            editorActive: false,
            activeEditorTool: null,
            selectedFeatures: [],
            crsCode: 'EPSG:3857',
            crsName: 'WGS 84 / Web Mercator',
            history: [
                { id: 1, action: 'Inisialisasi Project TDAHUB', time: '09:40' },
                { id: 2, action: 'Muat Layer: Batas Administrasi', time: '09:41' },
                { id: 3, action: 'Muat Layer: Jaringan Jalan', time: '09:41' },
                { id: 4, action: 'Muat Layer: Titik Fasilitas', time: '09:42' }
            ],
            redoStack: [],
            rulerPoints: [],
            polySelectPoints: [],
            selectedGeoTool: 'Buffer'
        };

const layersRegistry = [];
        function renderLayersList(filterText = '') {
            const container = document.getElementById('layers-list-container');
            container.innerHTML = '';

            const filtered = layersRegistry.filter(l => l.name.toLowerCase().includes(filterText.toLowerCase()));

            filtered.forEach(layer => {
                let symbolHTML = '';
                if (layer.type === 'point') {
                    symbolHTML = `<span class="w-3 h-3 rounded-full inline-block border border-white shadow-2xs" style="background:${layer.color}"></span>`;
                } else if (layer.type === 'line') {
                    symbolHTML = `<span class="w-3.5 h-1 rounded-full inline-block" style="background:${layer.color}"></span>`;
                } else if (layer.type === 'polygon') {
                    symbolHTML = `<span class="w-3.5 h-3 rounded-xs inline-block border" style="background:${layer.color}33; border-color:${layer.color}"></span>`;
                } else {
                    symbolHTML = `<svg class="w-3.5 h-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;
                }

                const row = document.createElement('div');
                row.className = 'flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-100/80 transition group';
                row.innerHTML = `
                    <label class="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                        <input type="checkbox" ${layer.visible ? 'checked' : ''} onchange="toggleLayerVisibility('${layer.id}')" class="rounded text-blue-600 focus:ring-blue-500 cursor-pointer">
                        <span class="flex items-center justify-center w-4 shrink-0">${symbolHTML}</span>
                        <span class="truncate text-xs font-medium ${layer.visible ? 'text-slate-800' : 'text-slate-400 line-through'}">${layer.name}</span>
                    </label>
                    <span class="text-[10px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded">${layer.count}</span>
                `;
                container.appendChild(row);
            });
        }

function toggleLayerVisibility(layerId) {
            const layer = layersRegistry.find(l => l.id === layerId);
            if (!layer) return;
            layer.visible = !layer.visible;
            engine.setVisible(layer);
            renderLayersList(document.getElementById('layer-filter-input').value);
            recordHistory(`${layer.visible ? 'Tampilkan' : 'Sembunyikan'} Layer: ${layer.name}`);
        }
        function filterLayers(val) {
            renderLayersList(val);
        }

        function setMapTool(toolName) {
            state.activeTool = toolName;
            closeAllDropdowns();

            // Clear active class from navigation/selection tools
            ['tool-zoom-in', 'tool-zoom-out', 'tool-pan', 'tool-select', 'tool-ruler'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.classList.remove('active');
            });

            const wrapper = document.getElementById('map-wrapper');
            wrapper.classList.remove('cursor-pan', 'cursor-crosshair', 'cursor-zoom-in', 'cursor-zoom-out', 'cursor-select');

            // Hide ruler card unless ruler is active
            const rulerCard = document.getElementById('ruler-overlay-card');
            if (toolName !== 'ruler') {
                rulerCard.classList.add('hidden');
            }

            let label = 'Pan / Geser';
            if (toolName === 'pan') {
                document.getElementById('tool-pan').classList.add('active');
                wrapper.classList.add('cursor-pan');
                engine.setDragPan(true);
                label = 'Pan / Geser';
            } else if (toolName === 'zoom-in') {
                document.getElementById('tool-zoom-in').classList.add('active');
                wrapper.classList.add('cursor-zoom-in');
                engine.setDragPan(false);
                label = 'Zoom In (Klik / Drag Kotak)';
            } else if (toolName === 'zoom-out') {
                document.getElementById('tool-zoom-out').classList.add('active');
                wrapper.classList.add('cursor-zoom-out');
                engine.setDragPan(true);
                label = 'Zoom Out (Klik Peta)';
            } else if (toolName === 'select-rect' || toolName === 'select-poly') {
                document.getElementById('tool-select').classList.add('active');
                wrapper.classList.add('cursor-select');
                engine.setDragPan(false);
                label = toolName === 'select-rect' ? 'Select by Rectangle' : 'Select by Polygon';
            } else if (toolName === 'ruler') {
                document.getElementById('tool-ruler').classList.add('active');
                wrapper.classList.add('cursor-crosshair');
                engine.setDragPan(true);
                rulerCard.classList.remove('hidden');
                label = 'Ruler / Ukur Jarak';
            }

            document.getElementById('active-tool-badge').textContent = label;
            engine.onToolChange(toolName);
        }
        function chooseSelectMode(mode, shortLabel) {
            state.selectMode = mode;
            document.getElementById('select-tool-label').textContent = shortLabel;
            state.polySelectPoints = [];
            engine.clearOverlay();
            setMapTool(mode);
            showToast(`Mode seleksi diubah ke ${mode === 'select-rect' ? 'Rectangle' : 'Polygon'}`, 'info');
        }

function zoomFullExtent() { engine.fullExtent(); recordHistory('Full Extent (Zoom ke semua layer)'); }
        function fixedZoom(delta) { engine.zoomBy(delta); }
        function clearSelection() { engine.clearSelection(); showToast('Semua seleksi fitur dibersihkan', 'info'); }
        function updateSelectionCounter() { document.getElementById('status-selected-count').textContent = engine.selectionCount(); }
        function clearRuler() { engine.clearRuler(); }
        function resetNorth() { engine.resetNorth(); }
        function changeBasemap(key) { engine.setBasemap(key); showToast(`Basemap diganti ke ${key.toUpperCase()}`, 'info'); }
        function toggleSidebar() {
            document.getElementById('left-sidebar').classList.toggle('hidden');
            document.getElementById('sidebar-expand-btn').classList.toggle('hidden');
            setTimeout(() => engine.updateSize(), 220);
        }
        function jumpToCoordinate(addMarker) {
            const a = parseFloat(document.getElementById('xy-input-lat').value);
            const b = parseFloat(document.getElementById('xy-input-lon').value);
            if (isNaN(a) || isNaN(b)) { showToast('Koordinat tidak valid', 'error'); return; }
            const fmt = document.getElementById('xy-format').value;
            engine.jumpTo(fmt, a, b, addMarker);
        }
        function handleGlobalSearch(e) {
            if (e.key !== 'Enter') return;
            const q = e.target.value.trim();
            const m = q.match(/^(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)$/);
            if (m) { engine.jumpTo('dd', parseFloat(m[1]), parseFloat(m[2]), true); return; }
            showToast(`Pencarian "${q}" belum mendukung nama fitur`, 'info');
        }
        function runGeoprocessing() { showToast('Geoprocessing dijalankan lewat backend (tahap berikutnya)', 'info'); closeModal('modal-geoprocess'); }
        function applyDataFrameCRS() {
            const sel = document.querySelector('input[name="crs-choice"]:checked').value;
            const [code, name] = sel.split('|');
            engine.setDataFrameCRS(code, name);
            closeModal('modal-dataframe');
            recordHistory(`Ganti Data Frame CRS: ${code}`);
            showToast(`Data Frame CRS: ${name} (${code})`, 'success');
        }
        function submitNewLayer() { document.getElementById('file-picker').click(); }
        // --- 7. SNAPPING & EDITOR CONTROLS (Bagian 11 - 23) ---
        function toggleMasterSnapping() {
            state.snappingEnabled = !state.snappingEnabled;
            const btn = document.getElementById('snap-master-btn');
            const label = document.getElementById('snap-master-label');
            const pill = document.getElementById('status-snap-pill');

            if (state.snappingEnabled) {
                btn.classList.add('active');
                label.textContent = 'Snap ON';
                pill.textContent = 'Snap: ON';
                pill.className = 'px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold';
            } else {
                btn.classList.remove('active');
                label.textContent = 'Snap OFF';
                pill.textContent = 'Snap: OFF';
                pill.className = 'px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-semibold';
            }
            showToast(`Snapping ${state.snappingEnabled ? 'diaktifkan' : 'dinonaktifkan'}`, 'info');
        }

        function toggleSnapType(type) {
            state.snapTypes[type] = !state.snapTypes[type];
            const el = document.getElementById(`snap-${type}`);
            if (state.snapTypes[type]) el.classList.add('active');
            else el.classList.remove('active');
        }

        // 15: Toggle Editing Session
        function toggleEditingSession() {
            state.editorActive = !state.editorActive;
            closeAllDropdowns();

            const dot = document.getElementById('editor-status-dot');
            const toggleText = document.getElementById('editor-toggle-text');
            const toggleIcon = document.getElementById('editor-toggle-icon');
            const saveBtn = document.getElementById('btn-save-edits');
            const statusPill = document.getElementById('status-editor-pill');
            const subtools = document.querySelectorAll('.editor-subtool');

            if (state.editorActive) {
                dot.className = 'w-2 h-2 rounded-full bg-emerald-500 absolute -top-0.5 -right-1 ring-2 ring-white animate-pulse-dot';
                toggleText.textContent = 'Stop Editing';
                toggleIcon.className = 'w-2.5 h-2.5 rounded-full bg-rose-500';
                saveBtn.disabled = false;
                statusPill.textContent = 'Editor: AKTIF';
                statusPill.className = 'px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold';
                subtools.forEach(b => b.disabled = false);
                setEditorTool('edit-select', 'Select Mode Editor');
                showToast('Sesi Editor Vektor dimulai. Tool editing (16–23) aktif.', 'success');
                recordHistory('Start Editing Session');
            } else {
                dot.className = 'w-2 h-2 rounded-full bg-slate-400 absolute -top-0.5 -right-1 ring-2 ring-white';
                toggleText.textContent = 'Start Editing';
                toggleIcon.className = 'w-2.5 h-2.5 rounded-full bg-emerald-500';
                saveBtn.disabled = true;
                statusPill.textContent = 'Editor: OFF';
                statusPill.className = 'px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-semibold';
                subtools.forEach(b => {
                    b.disabled = true;
                    b.classList.remove('active-emerald');
                });
                state.activeEditorTool = null;
                setMapTool('pan');
                showToast('Sesi Editor Vektor dihentikan.', 'info');
                recordHistory('Stop Editing Session');
            }
        }

        function setEditorTool(toolId, label) {
            if (!state.editorActive) return;
            state.activeEditorTool = label;
            document.querySelectorAll('.editor-subtool').forEach(b => b.classList.remove('active-emerald'));
            const activeBtn = Array.from(document.querySelectorAll('.editor-subtool')).find(b => b.getAttribute('onclick').includes(toolId));
            if (activeBtn) activeBtn.classList.add('active-emerald');
            document.getElementById('active-tool-badge').textContent = `Editor: ${label}`;
        }

        function saveEdits() {
            closeAllDropdowns();
            document.getElementById('project-save-status').textContent = 'Tersimpan';
            showToast('Seluruh perubahan geometri & atribut berhasil disimpan!', 'success');
            recordHistory('Save Edits');
        }

        // --- 9. GEOPROCESSING TOOLBOX (Bagian 24) ---
        function openGeoprocessingModal() {
            document.getElementById('modal-geoprocess').classList.remove('hidden');
        }

        function selectGeoTool(toolName) {
            state.selectedGeoTool = toolName;
            document.querySelectorAll('.geotool-card').forEach(card => {
                if (card.dataset.geotool === toolName) {
                    card.className = 'geotool-card p-2.5 rounded-xl border-2 border-blue-600 bg-blue-50/70 text-center transition';
                } else {
                    card.className = 'geotool-card p-2.5 rounded-xl border border-slate-200 hover:border-blue-300 text-center transition';
                }
            });
            document.getElementById('geo-buffer-param').style.display = toolName === 'Buffer' ? 'block' : 'none';
            document.getElementById('geo-output-name').value = `${toolName}_Output_Layer`;
        }

        function openDataFrameModal() {
            document.getElementById('modal-dataframe').classList.remove('hidden');
        }

        function openAddDataModal() {
            document.getElementById('modal-add-data').classList.remove('hidden');
        }

        // --- 11. QUICK ACCESS & HISTORY UNDO/REDO (Bagian 26 - 31) ---
        function handleQuickAction(type) {
            if (type === 'new') {
                clearSelection();
                clearRuler();
                engine.clearOverlay();
                document.getElementById('project-title-display').textContent = 'Untitled_Project.tdap';
                recordHistory('New Project dibuat');
                showToast('Project baru TDAHUB siap digunakan', 'info');
            } else if (type === 'browse') {
                switchSidebarTab('browser');
                showToast('Membuka Katalog Browser Project', 'info');
            } else if (type === 'save') {
                document.getElementById('project-save-status').textContent = 'Tersimpan';
                recordHistory('Save Project');
                showToast('Project TDAHUB berhasil disimpan', 'success');
            }
        }

        function recordHistory(actionText) {
            const now = new Date();
            const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
            state.history.unshift({ id: Date.now(), action: actionText, time: timeStr });
            if (state.history.length > 15) state.history.pop();
            renderHistoryDropdown();
        }

        function renderHistoryDropdown() {
            const list = document.getElementById('history-list');
            document.getElementById('history-count').textContent = state.history.length;
            list.innerHTML = state.history.map((item, idx) => `
                <li class="px-3 py-1.5 hover:bg-slate-50 flex items-center justify-between ${idx === 0 ? 'bg-blue-50/50 font-medium text-blue-700' : 'text-slate-600'}">
                    <span class="truncate pr-2">${item.action}</span>
                    <span class="text-[10px] font-mono text-slate-400 shrink-0">${item.time}</span>
                </li>
            `).join('');
        }

        function triggerUndo() {
            if (state.history.length <= 1) {
                showToast('Tidak ada aksi lagi untuk di-Undo', 'info');
                return;
            }
            const popped = state.history.shift();
            state.redoStack.push(popped);
            renderHistoryDropdown();
            showToast(`Undo: ${popped.action}`, 'info');
        }

        function triggerRedo() {
            if (state.redoStack.length === 0) {
                showToast('Tidak ada aksi untuk di-Redo', 'info');
                return;
            }
            const restored = state.redoStack.pop();
            state.history.unshift(restored);
            renderHistoryDropdown();
            showToast(`Redo: ${restored.action}`, 'info');
        }

        function switchRibbonTab(tabName) {
            document.querySelectorAll('.ribbon-tab').forEach(btn => {
                if (btn.dataset.tab === tabName) {
                    btn.className = 'ribbon-tab px-3.5 py-1.5 rounded-t-lg font-semibold bg-white text-blue-600 border-t-2 border-x border-t-blue-600 border-x-slate-200 -mb-[1px] shadow-2xs';
                } else {
                    btn.className = 'ribbon-tab px-3 py-1.5 rounded-t-lg font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 transition';
                }
            });

            const homePanel = document.getElementById('ribbon-panel-Home');
            const secPanel = document.getElementById('ribbon-panel-secondary');

            if (tabName === 'Home') {
                homePanel.classList.remove('hidden');
                secPanel.classList.add('hidden');
            } else {
                homePanel.classList.add('hidden');
                secPanel.classList.remove('hidden');
                document.getElementById('secondary-tab-title').textContent = `Modul ${tabName}`;
            }
        }

        function switchSidebarTab(tab) {
            const tabLayers = document.getElementById('sidebar-tab-layers');
            const tabBrowser = document.getElementById('sidebar-tab-browser');
            const contentLayers = document.getElementById('sidebar-content-layers');
            const contentBrowser = document.getElementById('sidebar-content-browser');

            if (tab === 'layers') {
                tabLayers.className = 'px-3 py-1.5 rounded-t-lg font-semibold text-blue-600 bg-white border-t border-x border-slate-200 -mb-[1px]';
                tabBrowser.className = 'px-3 py-1.5 rounded-t-lg font-medium text-slate-600 hover:text-slate-900';
                contentLayers.classList.remove('hidden');
                contentBrowser.classList.add('hidden');
            } else {
                tabBrowser.className = 'px-3 py-1.5 rounded-t-lg font-semibold text-blue-600 bg-white border-t border-x border-slate-200 -mb-[1px]';
                tabLayers.className = 'px-3 py-1.5 rounded-t-lg font-medium text-slate-600 hover:text-slate-900';
                contentBrowser.classList.remove('hidden');
                contentLayers.classList.add('hidden');
            }
        }

        function toggleDropdown(id) {
            const target = document.getElementById(id);
            const isHidden = target.classList.contains('hidden');
            closeAllDropdowns();
            if (isHidden) target.classList.remove('hidden');
        }

        function closeAllDropdowns() {
            ['history-dropdown', 'select-mode-dropdown', 'find-xy-popover', 'editor-dropdown'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.classList.add('hidden');
            });
        }

        function closeModal(id) {
            document.getElementById(id).classList.add('hidden');
        }

        // Global Search Bar (Ctrl+K & Coordinate/Feature Search)
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                document.getElementById('global-search-input').focus();
            }
            if (e.key === 'Escape') {
                closeAllDropdowns();
            }
        });

        function showToast(message, type = 'info') {
            const container = document.getElementById('toast-container');
            const toast = document.createElement('div');

            const badgeColor = type === 'success' ? 'bg-emerald-500' : type === 'error' ? 'bg-rose-500' : 'bg-blue-600';
            toast.className = 'pointer-events-auto bg-white/95 backdrop-blur-xs border border-slate-200 shadow-float rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-slate-800 transform transition-all duration-200 translate-y-2 opacity-0';
            toast.innerHTML = `
                <span class="w-2 h-2 rounded-full ${badgeColor} shrink-0"></span>
                <span class="font-medium">${message}</span>
            `;

            container.appendChild(toast);
            requestAnimationFrame(() => {
                toast.classList.remove('translate-y-2', 'opacity-0');
            });

            setTimeout(() => {
                toast.classList.add('opacity-0', 'translate-y-1');
                setTimeout(() => toast.remove(), 220);
            }, 3000);
        }

        // Close dropdowns when clicking outside
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.relative')) {
                closeAllDropdowns();
            }
        });

window.addEventListener('load', () => { renderLayersList(); renderHistoryDropdown(); });