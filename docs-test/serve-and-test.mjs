// Self-contained demo test runner: starts a static server over docs/,
// runs the Playwright browser test against it, then shuts the server down.
// `npm run test:demo`

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS_DIR = fileURLToPath(new URL('../docs', import.meta.url));
const PORT = 8793;

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown',
};

async function serveFile(res, path) {
  try {
    const data = await readFile(path);
    res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}

async function main() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const fsPath = join(DOCS_DIR, p);
    try {
      const s = await stat(fsPath);
      if (s.isDirectory()) {
        await serveFile(res, join(fsPath, 'index.html'));
      } else {
        await serveFile(res, fsPath);
      }
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });

  await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
  console.log(`serving docs/ at http://localhost:${PORT}`);

  // run.mjs is a standalone script (calls process.exit itself), so spawn it
  // as a child process rather than importing it as a module.
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [fileURLToPath(new URL('./run.mjs', import.meta.url)), `http://localhost:${PORT}`], {
    stdio: 'inherit',
  });

  const exitCode = await new Promise((resolve) => child.on('exit', resolve));
  server.close();
  process.exit(exitCode ?? 1);
}

main();
