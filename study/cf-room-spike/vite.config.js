import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';

// The Cloudflare plugin runs the Worker and the Room Durable Object (worker/index.js) inside
// workerd next to the Vite dev server, so `npm run dev` is the whole stack on one port.
export default defineConfig({
  plugins: [cloudflare()],
  server: { port: 5191 },
});
