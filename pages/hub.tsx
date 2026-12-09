import { createRoot, hydrateRoot } from 'react-dom/client';
import { Landing } from './Landing';
import '../styles/hub.css';
import '../styles/base.css';
import '../styles/components.css';
import './hub.css';

declare const __HUB_VERSION__: string;

// Set in the deploy's build settings; without it the page has no feedback button.
const endpoint = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_FEEDBACK_URL;
const feedback = endpoint ? { endpoint, site: 'hub', version: __HUB_VERSION__ } : undefined;

const root = document.getElementById('root')!;
if (root.hasChildNodes()) hydrateRoot(root, <Landing feedback={feedback} />);
else createRoot(root).render(<Landing feedback={feedback} />);
