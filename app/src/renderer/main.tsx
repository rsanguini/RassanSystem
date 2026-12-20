import { createRoot } from 'react-dom/client'
import './tema.css'
import { App } from './App'

// Soltar um arquivo na janela faria o Chromium abri-lo no lugar do programa.
for (const tipo of ['dragover', 'drop'] as const) window.addEventListener(tipo, (e) => e.preventDefault())

createRoot(document.getElementById('root')!).render(<App />)
