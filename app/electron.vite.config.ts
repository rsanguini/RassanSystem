import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

const alias = { '@': resolve(__dirname, 'src') }

// CSP estrita fica no index.html (produção). No modo dev, o Vite precisa de
// script inline (preâmbulo do React Refresh) e websocket (HMR).
const cspDev: Plugin = {
  name: 'rassan-csp-dev',
  apply: 'serve',
  transformIndexHtml(html) {
    return html.replace(
      /content="default-src 'self';/,
      `content="default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self' ws://localhost:*;`
    )
  }
}

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin()], resolve: { alias } },
  preload: { plugins: [externalizeDepsPlugin()], resolve: { alias } },
  renderer: { plugins: [react(), cspDev], resolve: { alias } }
})
