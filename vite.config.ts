import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function googleAnalyticsPlugin(): Plugin {
  return {
    name: 'inject-google-analytics',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (ctx.server) return html

        const measurementId = process.env.VITE_GA_MEASUREMENT_ID?.trim()
        if (!measurementId) return html

        const snippet = `
    <script async src="https://www.googletagmanager.com/gtag/js?id=${measurementId}"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', '${measurementId}', { send_page_view: false });
    </script>`

        return html.replace('</head>', `${snippet}\n  </head>`)
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), googleAnalyticsPlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\// },
            { name: 'supabase', test: /node_modules\/@supabase\// },
          ],
        },
      },
    },
  },
})
