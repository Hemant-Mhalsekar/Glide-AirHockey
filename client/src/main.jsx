import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/big-shoulders-display';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import './styles/global.css';

// The table's countdown and goal text use the display face too; ask for it now
// so the first countdown doesn't draw in the fallback font.
document.fonts?.load('800 40px "Big Shoulders Display Variable"').catch(() => {});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
