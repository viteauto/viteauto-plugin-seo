import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  // ESM 走 index.js（package.json 声明 type: module），CJS 走 index.cjs
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'es2020',
  platform: 'node',
  splitting: false,
  external: ['vite'],
})
