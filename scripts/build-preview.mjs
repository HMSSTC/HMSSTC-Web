import { spawnSync } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const previewBase = '/main_v1';
const outputDirectory = path.resolve('dist');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const build = spawnSync(npmCommand, ['run', 'build'], {
  cwd: process.cwd(),
  env: { ...process.env, SITE_BASE: previewBase },
  shell: process.platform === 'win32',
  stdio: 'inherit',
});

if (build.error) {
  console.error(build.error);
}

if (build.status !== 0) {
  process.exit(build.status ?? 1);
}

const draftBadge = '<div data-preview-badge style="position:fixed;right:16px;bottom:16px;z-index:99999;padding:8px 12px;border-radius:999px;background:#f59e0b;color:#111827;font:600 13px/1.2 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25)">&#x7DB2;&#x7AD9;&#x6539;&#x7248;&#x8349;&#x7A3F; &middot; main_v1</div>';
const robotsMeta = '<meta name="robots" content="noindex,nofollow,noarchive">';

async function listHtmlFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listHtmlFiles(absolutePath));
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      files.push(absolutePath);
    }
  }

  return files;
}

for (const htmlPath of await listHtmlFiles(outputDirectory)) {
  let html = await readFile(htmlPath, 'utf8');

  // Astro prefixes generated assets with `base`; this covers manually written
  // root-relative links such as /news, /missions, and /images/logo.svg.
  html = html.replace(
    /(\b(?:href|src|action)=["'])\/(?!\/|main_v1(?:\/|["']))/g,
    `$1${previewBase}/`,
  );
  html = html.replace(
    /(\b(?:href|src|action)=["'])\/(main_v1)(["'])/g,
    `$1/${previewBase.slice(1)}/$3`,
  );

  if (!html.includes('name="robots"')) {
    html = html.replace('</head>', `${robotsMeta}</head>`);
  }
  if (!html.includes('data-preview-badge')) {
    html = html.replace(/(<body\b[^>]*>)/i, `$1${draftBadge}`);
  }

  await writeFile(htmlPath, html, 'utf8');
}

console.log(`Preview build prepared for ${previewBase}/`);
