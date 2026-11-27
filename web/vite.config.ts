/**
 * Build, development server and test configuration of the web version.
 *
 * The production build is published at raulesteveza.github.io/tools/CRUD2Controller/, so it uses that base path;
 * the development server serves from the root.
 */
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  base: command === 'build' || isPreview ? '/tools/CRUD2Controller/' : '/',
  test: {
    // Core tests run in Node; interface tests opt into jsdom with a comment at the top of the file
    environment: 'node',
    // Node 25 has its own experimental localStorage, which hides the browser one of jsdom
    execArgv: ['--no-experimental-webstorage'],
  },
}))
