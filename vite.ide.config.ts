import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins:[react()],build:{outDir:'extension/webview',emptyOutDir:true,cssCodeSplit:false,rollupOptions:{input:'src/ide-webview.tsx',output:{entryFileNames:'app.js',assetFileNames:asset=>asset.name?.endsWith('.css')?'style.css':'[name][extname]',inlineDynamicImports:true}}}});
