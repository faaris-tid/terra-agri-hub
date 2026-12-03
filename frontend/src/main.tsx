import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { WebGISPage } from './modules/webgis/WebGISPage';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WebGISPage />
  </React.StrictMode>,
);
