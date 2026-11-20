import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

function adminDevRoutes() {
  return {
    name: 'admin-dev-routes',
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        if (/^\/manage(?:\/|\?|$)/.test(request.url || '')) {
          request.url = '/admin.html'
        }
        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const adminBuild = mode === 'admin'
  const adminDev = mode === 'admin-dev'
  const renderBuild = mode === 'public-render'
  const pagesBuild = mode === 'public-pages'
  const routeBase = adminBuild || adminDev ? '/manage' : renderBuild ? '/' : '/MepReact'

  return {
    base: adminBuild ? '/static/admin/' : adminDev || renderBuild ? '/' : '/MepReact/',
    plugins: [react(), ...(adminDev ? [adminDevRoutes()] : [])],
    define: { __APP_ROUTE_BASE__: JSON.stringify(routeBase) },
    build: {
      outDir: adminBuild ? 'dist-admin' : pagesBuild ? 'dist-pages' : 'dist',
      manifest: adminBuild,
      rollupOptions: {
        input: resolve(import.meta.dirname, adminBuild || adminDev ? 'admin.html' : 'index.html'),
      },
    },
    server: adminDev ? {
      proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false } },
    } : undefined,
  }
})
