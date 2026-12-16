import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function notices(): Plugin {
  const read = (file: string) => readFileSync(new URL('./node_modules/' + file, import.meta.url), 'utf8')
  const dependencies = [
    'react',
    'react-dom',
    'scheduler',
    'lucide-react',
    'three',
    'fflate',
    '@fontsource-variable/manrope',
    '@fontsource/ibm-plex-mono',
    '@o.z/ngspice-wasm',
  ]
  const source = [
    'Astra Circuits | Third-party credits and licenses',
    'Component artwork is rendered from the project’s procedural Three.js models.',
    'ngspice sources and project: https://ngspice.sourceforge.io/download.html',
    'WebAssembly build instructions: https://github.com/z-wasm/ngspice-wasm',
    'The application uses a separately replaceable ngspice module from npm.',
    'The reference 1N4148 model follows NXP parameters distributed in the PySpice examples.',
    'https://github.com/PySpice-org/PySpice/blob/master/examples/libraries/diode/switching/1N4148.lib',
    ...dependencies.map(
      (pkg) => pkg + ' ' + JSON.parse(read(pkg + '/package.json')).version + '\n\n' + read(pkg + '/LICENSE'),
    ),
    read('@o.z/ngspice-wasm/COPYING'),
  ].join('\n\n')
  return {
    name: 'bundle-notices',
    configureServer(server) {
      server.middlewares.use('/notices.txt', (_, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end(source)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'notices.txt', source })
    },
  }
}
export default defineConfig({
  plugins: [react(), notices()],
  optimizeDeps: { exclude: ['@o.z/ngspice-wasm'] },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    rollupOptions: { input: { main: 'index.html', radio: 'radio/index.html' } },
  },
})
