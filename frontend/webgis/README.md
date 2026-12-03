# TDAHUB WebGIS (OpenLayers)

Letakkan folder ini di root repo: `terra-agri-hub/webgis/` (di samping `frontend/`, tidak mengubahnya).

    cd webgis
    npm install
    npm run dev      # http://localhost:5174

Backend: `http://127.0.0.1:8000` (ubah lewat `VITE_API_URL`). Tambahkan `http://localhost:5174` ke CORS backend.

| Berkas | Isi |
|---|---|
| `index.html` | UI prototipe (ribbon, sidebar, modal), Leaflet dihapus |
| `public/legacy-ui.js` | logika UI prototipe; akses peta hanya lewat `window.engine` |
| `src/main.ts` | mesin OpenLayers: Data Frame CRS, layer, seleksi, ruler, Find XY |
| `src/import.ts` | drag & drop + Add Data (satu alur) |
| `src/api.ts` | pemanggil API (sama dengan `frontend/geoApi.ts`) |

Belum dikerjakan (masih tiruan dari prototipe): Undo/Redo, Snap/Modify/Draw editor, Geoprocessing toolbox, Browser tab.
