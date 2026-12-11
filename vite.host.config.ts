import { defineConfig } from 'vite';
export default defineConfig({
  build: {
    outDir: 'extension/generated',
    emptyOutDir: true,
    target: 'node18',
    lib: {entry:'src/architecture-contract.ts',formats:['cjs'],fileName:()=>'architecture-contract.cjs'},
  },
});
