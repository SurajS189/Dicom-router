import { defineConfig } from 'tsup';

export default defineConfig({
    entry: ['index.ts'],          // adjust if your entry differs
    target: 'node22',
    platform: 'node',
    format: ['cjs'],
    bundle: true,
    sourcemap: true,
    minify: false,
    outDir: 'dist-bundle',
    clean: true,

    skipNodeModulesBundle: false,
    // Force-bundle problem deps (extend list if others pop up)
    noExternal: ['ajv', 'axios', 'p-retry', 'is-network-error', 'yaml'],

    // (optional) be explicit that JSON imports are allowed
    esbuildOptions(o) {
        o.loader = { '.json': 'json', ...(o.loader ?? {}) };
    },
});
