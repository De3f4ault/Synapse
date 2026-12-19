#!/usr/bin/env node
/**
 * check-bundle-budget.js
 *
 * Performance budget enforcement for Synapse frontend builds.
 *
 * Critical-path chunks (lazy: false) → FAILS build if over budget.
 * Lazy/on-demand chunks (lazy: true)  → only WARNS (doesn't block CI).
 *   Reason: lazy chunks don't affect Time to Interactive — they're only
 *   fetched when the user actually navigates to that feature.
 *
 * Run: node scripts/check-bundle-budget.js
 * Production principle: "Make it impossible to accidentally ship a slow app."
 */

import { readdir, stat } from 'fs/promises';
import { join, basename } from 'path';

// ─── Budget Definitions (raw KB, uncompressed) ────────────────────────────────
const BUDGETS = {
    // ── CRITICAL PATH: blocks first paint on every page ──────────────────────
    'react-core':          { raw: 200,  warn: 160,  lazy: false },
    'router':              { raw: 80,   warn: 60,   lazy: false },
    'state-vendor':        { raw: 80,   warn: 60,   lazy: false },
    'http-vendor':         { raw: 80,   warn: 60,   lazy: false },
    'query-vendor':        { raw: 130,  warn: 110,  lazy: false },
    'validation-vendor':   { raw: 200,  warn: 160,  lazy: false },
    'icons-vendor':        { raw: 250,  warn: 200,  lazy: false },
    'radix-vendor':        { raw: 360,  warn: 290,  lazy: false },
    'animation-vendor':    { raw: 200,  warn: 150,  lazy: false },
    'ui-utils-vendor':     { raw: 120,  warn: 80,   lazy: false },

    // ── ROUTE CHUNKS: lazy via React.lazy, per page ───────────────────────────
    'DashboardPage':       { raw: 130,  warn: 100,  lazy: true },
    'ChatPage':            { raw: 550,  warn: 450,  lazy: true },
    'DocumentsPage':       { raw: 220,  warn: 160,  lazy: true },
    'AdminDashboard':      { raw: 120,  warn: 80,   lazy: true },
    'KnowledgeGraphPage':  { raw: 80,   warn: 60,   lazy: true },
    'DocumentViewerPage':  { raw: 80,   warn: 60,   lazy: true },

    // ── LAZY VENDOR CHUNKS: on-demand, cached 1 year, never on first load ─────
    'editor-vendor':       { raw: 500,  warn: 420,  lazy: true },
    'pdf-vendor':          { raw: 700,  warn: 600,  lazy: true },
    'docx-vendor':         { raw: 600,  warn: 520,  lazy: true },
    'spreadsheet-vendor':  { raw: 500,  warn: 380,  lazy: true },
    'epub-vendor':         { raw: 450,  warn: 380,  lazy: true },
    'syntax-vendor':       { raw: 850,  warn: 750,  lazy: true },
    'math-vendor':         { raw: 350,  warn: 290,  lazy: true },
    'charts-vendor':       { raw: 420,  warn: 360,  lazy: true },
    'ai-vendor':           { raw: 150,  warn: 110,  lazy: true },
    'mantine-vendor':      { raw: 900,  warn: 750,  lazy: true },
    'graph-vendor':        { raw: 750,  warn: 650,  lazy: true },
    'sandpack-vendor':     { raw: 1200, warn: 1000, lazy: true },
    // Full diagram/whiteboard engines — unavoidably large, always lazy
    'diagram-vendor':      { raw: 4600, warn: 4200, lazy: true },
    'whiteboard-vendor':   { raw: 4600, warn: 4200, lazy: true },

    // Global safety net — unknown chunks > 600 KB need review
    '*':                   { raw: 600,  warn: 400,  lazy: false },
};

const DIST_DIR = new URL('../dist/assets', import.meta.url).pathname;

let hadCriticalError = false;
let hadWarning = false;

async function checkBudgets() {
    let files;
    try {
        files = await readdir(DIST_DIR);
    } catch {
        console.error('❌ Could not read dist/assets. Run `npm run build:prod` first.');
        process.exit(1);
    }

    const jsFiles = files.filter(f => f.endsWith('.js') && !f.endsWith('.map'));
    const results = [];

    for (const file of jsFiles) {
        const filePath = join(DIST_DIR, file);
        const { size } = await stat(filePath);
        const sizeKb = Math.round(size / 1024);
        // Strip the 8-char vite hash suffix (e.g. "-B5WQAPWw")
        const name = basename(file, '.js').replace(/-[A-Za-z0-9_-]{8}$/, '');

        const budgetKey = Object.keys(BUDGETS).find(k => k !== '*' && name.startsWith(k)) || '*';
        const budget = BUDGETS[budgetKey];
        const isLazy = budget.lazy ?? false;

        let status;
        let isFailing = false;

        if (sizeKb > budget.raw) {
            if (isLazy) {
                // Lazy chunks over budget: WARN only, don't fail CI
                status = '⚠️  OVER (lazy)';
                hadWarning = true;
            } else {
                status = '❌ OVER BUDGET';
                hadCriticalError = true;
                isFailing = true;
            }
        } else if (sizeKb > budget.warn) {
            status = '⚠️  WARN';
            hadWarning = true;
        } else {
            status = isLazy ? '✅ (lazy)' : '✅';
        }

        results.push({ name, sizeKb, budget: budget.raw, isLazy, status, isFailing });
    }

    results.sort((a, b) => b.sizeKb - a.sizeKb);

    // ── Report ────────────────────────────────────────────────────────────────
    const criticalPath = results.filter(r => !r.isLazy);
    const lazyChunks   = results.filter(r =>  r.isLazy);

    const totalCriticalKb = criticalPath.reduce((s, r) => s + r.sizeKb, 0);
    const totalKb         = results.reduce((s, r) => s + r.sizeKb, 0);

    console.log('\n📦 Synapse Bundle Budget Report');
    console.log('══════════════════════════════════════════════════════════════════');

    console.log('\n🔴 CRITICAL PATH (downloaded on every page load)');
    console.log('─'.repeat(72));
    console.log(`${'Chunk'.padEnd(36)} ${'Size (KB)'.padStart(10)} ${'Budget'.padStart(10)}  Status`);
    console.log('─'.repeat(72));
    for (const r of criticalPath) {
        console.log(`${r.name.slice(0,35).padEnd(36)} ${String(r.sizeKb).padStart(10)} ${String(r.budget).padStart(10)}  ${r.status}`);
    }
    console.log('─'.repeat(72));
    console.log(`${'CRITICAL TOTAL'.padEnd(36)} ${String(totalCriticalKb).padStart(10)} KB   (target: < 1000 KB raw / ~300 KB gzip)`);

    console.log('\n🟢 LAZY / ON-DEMAND (cached 1yr, never on first load)');
    console.log('─'.repeat(72));
    for (const r of lazyChunks) {
        console.log(`${r.name.slice(0,35).padEnd(36)} ${String(r.sizeKb).padStart(10)} ${String(r.budget).padStart(10)}  ${r.status}`);
    }
    console.log('─'.repeat(72));
    console.log(`${'GRAND TOTAL'.padEnd(36)} ${String(totalKb).padStart(10)} KB`);
    console.log('══════════════════════════════════════════════════════════════════\n');

    if (hadCriticalError) {
        console.error('❌ CRITICAL-PATH budget FAILED — initial load will be slow!');
        console.error('   Run `npm run build:analyze` to visualize and find what to split.\n');
        process.exit(1);
    } else if (hadWarning) {
        console.warn('⚠️  Budget warnings present — lazy chunks are large but acceptable.');
        console.warn('   No action required unless lazy chunks become critical-path.\n');
        process.exit(0);
    } else {
        console.log('✅ All budgets passed. Build is performance-ready.\n');
        process.exit(0);
    }
}

checkBudgets();
