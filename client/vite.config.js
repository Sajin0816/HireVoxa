import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

function resolveBuildPreviewApiBaseUrl() {
  if (process.env.VITE_API_BASE_URL && process.env.VITE_API_BASE_URL.trim() !== '') {
    return process.env.VITE_API_BASE_URL.trim();
  }
  if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_BRANCH_URL) {
    const branchHost = process.env.VERCEL_BRANCH_URL.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (branchHost.startsWith('hirevoxa-git-') && branchHost.endsWith('.vercel.app')) {
      return `https://${branchHost.replace(/^hirevoxa-git-/, 'hirevoxa-server-git-')}/api`;
    }
  }
  return '';
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_VERCEL_ENV': JSON.stringify(process.env.VERCEL_ENV || process.env.VITE_VERCEL_ENV || ''),
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify(resolveBuildPreviewApiBaseUrl())
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true
      }
    }
  }
})
