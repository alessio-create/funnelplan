import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { claudeBridge } from './server/bridge.ts';

export default defineConfig({ plugins: [react(), claudeBridge()] });
