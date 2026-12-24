/**
 * Universal Server-Only Guard for Next.js and Node.js CLI runtime.
 *
 * Prevents client-side browser bundling while allowing Next.js API routes,
 * server actions, and standalone CLI scripts (tsx/node) to execute safely.
 */

export function assertServerOnly(moduleName: string): void {
  // 1. Detect standard browser environment
  if (typeof window !== 'undefined' || typeof document !== 'undefined') {
    throw new Error(`FATAL: ${moduleName} must NEVER be imported or executed in browser context`);
  }

  // 2. Detect worker threads/web workers pretending to be non-window
  if (typeof self !== 'undefined' && typeof (self as any).importScripts === 'function') {
    throw new Error(`FATAL: ${moduleName} must NEVER be executed in a browser WebWorker context`);
  }

  // 3. Ensure Node.js process environment is present
  if (typeof process === 'undefined' || !process.versions || !process.versions.node) {
    throw new Error(`FATAL: ${moduleName} requires a Node.js server execution environment`);
  }
}
