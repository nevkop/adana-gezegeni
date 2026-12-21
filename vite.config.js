import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // alt klasörde de (GitHub Pages) çalışsın
  // Proje Google Drive sürücüsünde: önbellek yerel diskte dursun,
  // dosya değişiklikleri de yoklama ile izlensin.
  cacheDir: join(tmpdir(), 'vite-three-js-animasyon'),
  server: { port: 5173, strictPort: true, watch: { usePolling: true, interval: 500 } },
});
