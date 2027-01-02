import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import fs from 'fs'

function dynamicSeoPlugin(env) {
  const getDomain = () => {
    return (
      env.VITE_FRONTEND_URL ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : 'https://billing-software-sigma.vercel.app')
    ).replace(/\/+$/, '')
  }

  return {
    name: 'dynamic-seo',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0]
        const isPublicMarkdown =
          cleanUrl === '/llms.txt' ||
          cleanUrl === '/llms-full.txt' ||
          cleanUrl === '/landing.md' ||
          (cleanUrl.startsWith('/docs/') && cleanUrl.endsWith('.md'))

        if (isPublicMarkdown) {
          const publicDir = path.resolve(__dirname, 'public')
          const filePath = path.resolve(publicDir, cleanUrl.slice(1))
          if (filePath.startsWith(publicDir + path.sep) && fs.existsSync(filePath)) {
            const domain = (env.VITE_FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '')
            const content = fs.readFileSync(filePath, 'utf8').replace(/%DOMAIN%/g, domain)
            res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.end(content)
            return
          }
        }
        next()
      })
    },
    writeBundle() {
      const outDir = path.resolve(__dirname, 'dist')
      const domain = getDomain()
      
      const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${domain}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>
  <url><loc>${domain}/landing</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>
  <url><loc>${domain}/login</loc><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${domain}/register</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${domain}/privacy-policy</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>
  <url><loc>${domain}/terms</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>
</urlset>`

      const robots = [
        'User-agent: Google-Extended',
        'Allow: /',
        '',
        'User-agent: GPTBot',
        'Allow: /',
        '',
        'User-agent: OAI-SearchBot',
        'Allow: /',
        '',
        'User-agent: ChatGPT-User',
        'Allow: /',
        '',
        'User-agent: ClaudeBot',
        'Allow: /',
        '',
        'User-agent: PerplexityBot',
        'Allow: /',
        '',
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        '',
        `Sitemap: ${domain}/sitemap.xml`,
      ].join('\n')

      fs.writeFileSync(path.join(outDir, 'sitemap.xml'), sitemap)
      fs.writeFileSync(path.join(outDir, 'robots.txt'), robots)

      // Replace %DOMAIN% placeholder across all public AI/Markdown artifacts in dist/
      const markdownTargets = ['llms.txt', 'llms-full.txt', 'landing.md']
      const docsOutDir = path.join(outDir, 'docs')
      if (fs.existsSync(docsOutDir)) {
        for (const entry of fs.readdirSync(docsOutDir)) {
          if (entry.endsWith('.md')) {
            markdownTargets.push(path.join('docs', entry))
          }
        }
      }

      for (const relPath of markdownTargets) {
        const filePath = path.join(outDir, relPath)
        if (fs.existsSync(filePath)) {
          const content = fs.readFileSync(filePath, 'utf8')
          fs.writeFileSync(filePath, content.replace(/%DOMAIN%/g, domain))
        }
      }
    }
  }
}

function chunkGraphGuardPlugin() {
  return {
    name: 'chunk-graph-guard',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((item) => item.type === 'chunk')
      const chunkMap = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))

      // 1. Detect any circular static ES module import across all emitted chunks
      const state = new Map() // 0 = unvisited, 1 = visiting, 2 = visited
      const stack = []
      const visit = (fileName) => {
        const currentState = state.get(fileName) || 0
        if (currentState === 2) return
        if (currentState === 1) {
          const cycleStart = stack.indexOf(fileName)
          const cyclePath = stack.slice(cycleStart).concat(fileName).join(' -> ')
          this.error(`[chunk-graph-guard] Fatal circular ES module chunk dependency detected: ${cyclePath}`)
        }
        state.set(fileName, 1)
        stack.push(fileName)
        const chunk = chunkMap.get(fileName)
        if (chunk) {
          for (const importedFile of chunk.imports) {
            if (chunkMap.has(importedFile)) {
              visit(importedFile)
            }
          }
        }
        stack.pop()
        state.set(fileName, 2)
      }
      for (const chunk of chunks) {
        visit(chunk.fileName)
      }

      // 2. Assert vendor-react is a strict Level-0 leaf chunk (zero external static imports)
      const reactChunk = chunks.find((c) => c.name === 'vendor-react')
      if (reactChunk && reactChunk.imports.length > 0) {
        this.error(
          `[chunk-graph-guard] vendor-react must remain a zero-dependency leaf chunk, but statically imports: ${reactChunk.imports.join(', ')}`
        )
      }

      // 3. Assert no entry chunk transitively reaches vendor-charts via static imports
      const chartsChunk = chunks.find((c) => c.name === 'vendor-charts')
      if (chartsChunk) {
        const entryChunks = chunks.filter((c) => c.isEntry)
        for (const entry of entryChunks) {
          const seen = new Set()
          const queue = [...entry.imports]
          while (queue.length > 0) {
            const next = queue.shift()
            if (seen.has(next)) continue
            seen.add(next)
            if (next === chartsChunk.fileName) {
              this.error(
                `[chunk-graph-guard] Entry chunk "${entry.fileName}" statically reaches lazy chunk "${chartsChunk.fileName}". Keep vendor-charts isolated to Dashboard/Reports.`
              )
            }
            const depChunk = chunkMap.get(next)
            if (depChunk) {
              for (const dep of depChunk.imports) queue.push(dep)
            }
          }
        }
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), dynamicSeoPlugin(env), chunkGraphGuardPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normId = id.replace(/\\/g, '/');
            // Anchor Rollup's virtual CommonJS interop helpers (\0commonjsHelpers.js)
            // inside vendor-react (Level-0 leaf chunk) so Rollup never places them in
            // lazy vendor chunks like vendor-charts (which would create a fatal
            // vendor-react <-> vendor-charts ES module circular dependency).
            if (normId.includes('commonjsHelpers')) {
              return 'vendor-react';
            }
            if (!normId.includes('node_modules')) return;
            if (
              /\/node_modules\/(?:react|react-dom|react-router|react-router-dom|scheduler|cookie|set-cookie-parser)\//.test(normId)
            ) {
              return 'vendor-react';
            }
            if (/\/node_modules\/(?:framer-motion|motion-dom|motion-utils)\//.test(normId)) {
              return 'vendor-motion';
            }
            if (/\/node_modules\/(?:recharts|victory-vendor|internmap|d3-[^/]+)\//.test(normId)) {
              return 'vendor-charts';
            }
            if (normId.includes('/node_modules/@tanstack/')) return 'vendor-query';
            if (normId.includes('/node_modules/lucide-react/')) return 'vendor-icons';
            if (normId.includes('/node_modules/gsap/')) return 'vendor-gsap';
          }
        }
      }
    },
    server: {
    host: true,
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true
      }
    }
  }
  }
})
