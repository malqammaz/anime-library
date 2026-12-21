import { fileURLToPath, URL } from 'node:url'
import { createHash } from 'node:crypto'
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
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
      for (const [dir, html] of [['app','index.html'],['admin','admin.html']]) {
        mkdirSync(join(outputPath,dir),{recursive:true})
        copyFileSync(join(outputPath,html),join(outputPath,dir,'index.html'))
      }
      const hash = createHash('sha256')
      for (const name of Object.keys(bundle).sort()) hash.update(name)
      const adminPage = readFileSync(join(outputPath,'admin','index.html'),'utf8')
      if(!adminPage.includes('/anime-library/admin.webmanifest')) throw Error('Missing admin manifest')
      for (const file of ['admin.webmanifest','manifest.webmanifest']) {
        const manifest=JSON.parse(readFileSync(join(outputPath,file),'utf8'))
        if(!manifest.start_url.startsWith(manifest.scope)) throw Error('Invalid PWA scope')
        for (const icon of manifest.icons) readFileSync(join(outputPath,icon.src))
      }
      const version = hash.copy().digest('hex').slice(0,16)
      const adminWorker = join(outputPath,'admin','sw.js')
      writeFileSync(adminWorker,readFileSync(adminWorker,'utf8').replace('__BUILD__',version))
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
