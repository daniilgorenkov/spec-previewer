import { isBuiltin } from 'node:module';
import { defineConfig } from 'vite';
export default defineConfig({
  resolve: {conditions:['node'],mainFields:['module','main']},
  build: {
    outDir: 'extension/generated',
    emptyOutDir: true,
    target: 'node18',
    rollupOptions: {external:isBuiltin},
    lib: {entry:'src/architecture-host.ts',formats:['cjs'],fileName:()=>'architecture-contract.cjs'},
  },
});
