// Global dari public/legacy-ui.js (skrip klasik, UI murni).
declare const state: any;
declare const layersRegistry: any[];
declare function renderLayersList(filter?: string): void;
declare function updateSelectionCounter(): void;
declare function showToast(message: string, type?: "info" | "success" | "error" | "warning"): void;
declare function recordHistory(text: string): void;
declare function closeModal(id: string): void;
