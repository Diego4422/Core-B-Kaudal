import { historyQuery } from './api/history-query';
import { bootstrap } from './bootstrap';
import { mount } from './mount';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró la raíz de Kaudal.');

const runtime = await bootstrap(window.location.origin);
void runtime.client.prefetchQuery(historyQuery(runtime.api));
mount(root, runtime);
