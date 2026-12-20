import { fileURLToPath, URL } from 'node:url'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

let outputPath;

export default defineConfig({
  base: '/anime-library/',
  plugins: [vue(), {
    name: 'version-service-worker',
    apply: 'build',
    configResolved(config) { outputPath = resolve(config.root, config.build.outDir) },
    writeBundle(_options, bundle) {
      const hash = createHash('sha256')
      for (const name of Object.keys(bundle).sort()) hash.update(name)
      const path = join(outputPath, 'sw.js')
      const source = readFileSync(path, 'utf8')
      hash.update(source)
      writeFileSync(path, source.replace('anime-library-shell-v3', 'anime-library-shell-' + hash.digest('hex').slice(0, 16)))
    },
  }],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        admin: fileURLToPath(new URL('./admin.html', import.meta.url)),
        player: fileURLToPath(new URL('./video-player.html', import.meta.url)),
      },
    },
  },
})
