import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { okaybasePlugin } from '@okaybase/vite-plugin'

export default defineConfig({
  plugins: [react(), okaybasePlugin()],
})
