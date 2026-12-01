import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// --mode sample: 서버 없이 샘플 데이터로 여는 묶음을 dist-sample에 만든다(도구/샘플.mjs가 한 파일로 합친다)
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: mode === 'sample' ? './' : '/',
  build: mode === 'sample' ? { outDir: 'dist-sample', cssCodeSplit: false, modulePreload: false } : {},
  server: { port: 5180, strictPort: false },
  preview: { port: 5181 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
} as any));
