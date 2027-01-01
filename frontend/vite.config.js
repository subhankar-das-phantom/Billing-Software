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

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), dynamicSeoPlugin(env)],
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
            if (!normId.includes('node_modules')) return;
            if (
              normId.includes('/react/') ||
              normId.includes('/react-dom/') ||
              normId.includes('/react-router') ||
              normId.includes('/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (normId.includes('/framer-motion/')) return 'vendor-motion';
            if (normId.includes('/recharts/') || normId.includes('/d3-')) return 'vendor-charts';
            if (normId.includes('/@tanstack/')) return 'vendor-query';
            if (normId.includes('/lucide-react/')) return 'vendor-icons';
            if (normId.includes('/gsap/')) return 'vendor-gsap';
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
