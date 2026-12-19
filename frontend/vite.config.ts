import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { visualizer } from 'rollup-plugin-visualizer';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
    plugins: [
        react(),
        // Bundle visualizer — only runs when ANALYZE=true
        ...(process.env.ANALYZE === 'true'
            ? [visualizer({ open: true, gzipSize: true, brotliSize: true, filename: 'dist/stats.html' })]
            : []),
    ],

    resolve: {
        alias: {
            '@': path.resolve(__dirname, './src'),
            // Force deduplication of Prosemirror modules to prevent "Duplicate use of selection JSON ID"
            'prosemirror-state': path.resolve(__dirname, 'node_modules/prosemirror-state'),
            'prosemirror-view': path.resolve(__dirname, 'node_modules/prosemirror-view'),
            'prosemirror-model': path.resolve(__dirname, 'node_modules/prosemirror-model'),
            'prosemirror-transform': path.resolve(__dirname, 'node_modules/prosemirror-transform'),
        },
    },

    server: {
        port: 3000,
        host: true,
        allowedHosts: true,
        proxy: {
            '/api': {
                target: 'http://localhost:8000',
                changeOrigin: true,
                secure: false,
            },
            '/ws': {
                target: 'ws://localhost:8000',
                ws: true,
                changeOrigin: true,
            },
        },
    },

    build: {
        outDir: 'dist',
        sourcemap: mode !== 'production', // Sourcemaps in dev builds only
        // Target modern browsers — enables smaller output (no IE11 polyfills)
        target: 'es2020',
        // Enable CSS code splitting per chunk
        cssCodeSplit: true,
        // Raise warning threshold — we'll enforce budgets via script instead
        chunkSizeWarningLimit: 600,

        rollupOptions: {
            output: {
                // ─── 12-Tier Surgical Vendor Splitting ────────────────────
                // Using a function (not object) allows per-module-ID inspection.
                // Key insight: granular chunks = long cache lifetimes.
                // Updating ChatPage only invalidates ChatPage chunk, not the world.
                manualChunks(id) {
                    // ── Tier 1: Core framework (never changes between deploys) ──
                    if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/'))
                        return 'react-core';

                    if (id.includes('/node_modules/react-router-dom/') || id.includes('/node_modules/react-router/'))
                        return 'router';

                    // ── Tier 2: State & Data layer ──
                    if (id.includes('/node_modules/@tanstack/react-query'))
                        return 'query-vendor';
                    if (id.includes('/node_modules/zustand'))
                        return 'state-vendor';
                    if (id.includes('/node_modules/axios'))
                        return 'http-vendor';
                    if (id.includes('/node_modules/zod'))
                        return 'validation-vendor';

                    // ── Tier 3: UI Shell (present on every page) ──
                    if (id.includes('/node_modules/@radix-ui/'))
                        return 'radix-vendor';
                    if (id.includes('/node_modules/framer-motion'))
                        return 'animation-vendor';
                    if (id.includes('/node_modules/lucide-react'))
                        return 'icons-vendor';
                    if (
                        id.includes('/node_modules/sonner/') ||
                        id.includes('/node_modules/clsx/') ||
                        id.includes('/node_modules/tailwind-merge/') ||
                        id.includes('/node_modules/class-variance-authority/')
                    )
                        return 'ui-utils-vendor';

                    // ── Tier 4: Rich text editor (Notes pages only) ──
                    if (id.includes('/node_modules/@tiptap/') || id.includes('/node_modules/prosemirror-'))
                        return 'editor-vendor';

                    // ── Tier 5: Heavyweight document viewers (opens a doc only) ──
                    if (
                        id.includes('/node_modules/@react-pdf-viewer/') ||
                        id.includes('/node_modules/react-pdf/') ||
                        id.includes('/node_modules/pdfjs-dist/')
                    )
                        return 'pdf-vendor';
                    if (id.includes('/node_modules/mammoth'))
                        return 'docx-vendor';
                    if (id.includes('/node_modules/xlsx') || id.includes('/node_modules/papaparse'))
                        return 'spreadsheet-vendor';
                    if (id.includes('/node_modules/react-reader') || id.includes('/node_modules/epubjs'))
                        return 'epub-vendor';

                    // ── Tier 6: Diagrams & Visualization (Notes / Knowledge Graph) ──
                    if (
                        id.includes('/node_modules/mermaid') ||
                        id.includes('/node_modules/d3-') ||
                        (id.includes('/node_modules/d3/') && !id.includes('/node_modules/d3-'))
                    )
                        return 'diagram-vendor';
                    if (id.includes('/node_modules/cytoscape'))
                        return 'graph-vendor';

                    // ── Tier 7: Whiteboard (Excalidraw notes only) ──
                    if (id.includes('/node_modules/@excalidraw/'))
                        return 'whiteboard-vendor';

                    // ── Tier 8: Code highlighting (Chat / Notes code blocks) ──
                    if (
                        id.includes('/node_modules/react-syntax-highlighter') ||
                        id.includes('/node_modules/prism-react-renderer') ||
                        id.includes('/node_modules/highlight.js')
                    )
                        return 'syntax-vendor';

                    // ── Tier 9: Math rendering (Notes with LaTeX) ──
                    if (
                        id.includes('/node_modules/katex') ||
                        id.includes('/node_modules/rehype-katex') ||
                        id.includes('/node_modules/remark-math')
                    )
                        return 'math-vendor';

                    // ── Tier 10: Charts (Dashboard analytics tab only) ──
                    if (id.includes('/node_modules/recharts'))
                        return 'charts-vendor';

                    // ── Tier 11: AI SDK (Chat / AI design pages only) ──
                    if (id.includes('/node_modules/@ai-sdk/') || id.includes('/node_modules/ai/'))
                        return 'ai-vendor';

                    // ── Tier 12: Sandpack live code editor (React artifact preview only) ──
                    if (id.includes('/node_modules/@codesandbox/') || id.includes('/node_modules/sandpack'))
                        return 'sandpack-vendor';

                    // ── Tier 13: Remaining Mantine UI (admin dashboard) ──
                    if (id.includes('/node_modules/@mantine/'))
                        return 'mantine-vendor';
                },
            },
        },
    },

    optimizeDeps: {
        include: [
            'react',
            'react-dom',
            '@tanstack/react-query',
            'axios',
            'zustand',
            'framer-motion',
            'recharts',
            'dayjs',
            'prism-react-renderer',
            'mermaid',
            '@braintree/sanitize-url',
        ],
    },

    envPrefix: 'VITE_',
}));
