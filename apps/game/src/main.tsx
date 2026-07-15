import { createRoot } from 'react-dom/client';
import { gameBrand } from '@pokentara/config';
import '@pokentara/ui/tokens.css';
import '@pokentara/ui/base.css';
import './styles/app.css';
import App from './App';

document.title = gameBrand.name;

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

// Note: no StrictMode wrapper — its double-invoked effects would create and
// destroy the Phaser runtime twice on every dev mount.
createRoot(container).render(<App />);
