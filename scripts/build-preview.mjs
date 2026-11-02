import { spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const previewBase = '/draft';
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

const draftBadge = '<div data-preview-badge style="position:fixed;right:16px;bottom:16px;z-index:99999;padding:8px 12px;border-radius:999px;background:#f59e0b;color:#111827;font:600 13px/1.2 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25)">&#x7DB2;&#x7AD9;&#x6539;&#x7248;&#x8349;&#x7A3F; &middot; draft</div>';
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
    /(\b(?:href|src|action)=["'])\/(?!\/|draft(?:\/|["']))/g,
    `$1${previewBase}/`,
  );
  html = html.replace(
    /(\b(?:href|src|action)=["'])\/(draft)(["'])/g,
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

const homepagePath = path.join(outputDirectory, 'index.html');
const homeV1Directory = path.join(outputDirectory, 'home', 'v1');
await mkdir(homeV1Directory, { recursive: true });
const homeV1Path = path.join(homeV1Directory, 'index.html');
try {
  await readFile(homeV1Path, 'utf8');
} catch {
  // Until a designed v1 route exists, keep the current homepage as a baseline.
  await writeFile(homeV1Path, await readFile(homepagePath, 'utf8'), 'utf8');
}

const selectorPage = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex,nofollow,noarchive">
  <title>HMSSTC &#x7DB2;&#x7AD9;&#x6539;&#x7248;&#x8349;&#x7A3F;</title>
  <style>
    :root{color-scheme:dark;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#07101f;color:#f8fafc}
    *{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(circle at 80% 0,#173d72 0,transparent 38%),#07101f}
    main{width:min(1080px,calc(100% - 40px));margin:auto;padding:72px 0}p{color:#a9b7cc;line-height:1.7}h1{font-size:clamp(2rem,5vw,4rem);margin:.2em 0}
    .eyebrow{color:#75a8ff;font-weight:700;letter-spacing:.18em}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px;margin-top:42px}
    .card{display:block;padding:28px;border:1px solid #263a58;border-radius:18px;background:#101c2e;color:inherit;text-decoration:none;transition:.2s transform,.2s border-color}
    .card:hover{transform:translateY(-3px);border-color:#75a8ff}.tag{display:inline-block;padding:5px 9px;border-radius:999px;background:#173d72;color:#bcd5ff;font-size:.78rem}
    .path{font-family:ui-monospace,monospace;color:#75a8ff;font-size:.85rem}footer{margin-top:52px;color:#78879c;font-size:.85rem}
  </style>
</head>
<body><main>
  <div class="eyebrow">HMSSTC WEBSITE DRAFTS</div>
  <h1>&#x7DB2;&#x7AD9;&#x6539;&#x7248;&#x63D0;&#x6848;</h1>
  <p>&#x8ACB;&#x9078;&#x64C7;&#x8981;&#x6AA2;&#x8996;&#x7684;&#x9801;&#x9762;&#x8207;&#x7248;&#x672C;&#x3002;&#x6BCF;&#x500B;&#x7248;&#x672C;&#x7DB2;&#x5740;&#x90FD;&#x6703;&#x4FDD;&#x7559;&#xFF0C;&#x65B9;&#x4FBF;&#x4E3B;&#x4EFB;&#x8207;&#x8FA6;&#x516C;&#x5BA4;&#x540C;&#x4EC1;&#x6BD4;&#x8F03;&#x3002;</p>
  <section class="grid">
    <a class="card" href="/draft/home/v1/"><span class="tag">v1</span><h2>&#x9996;&#x9801;&#x63D0;&#x6848;</h2><p>&#x4F9D;&#x64DA;&#x6703;&#x8B70;&#x65B9;&#x5411;&#x8A2D;&#x8A08;&#x7684;&#x4F01;&#x696D;&#x5F62;&#x8C61;&#x9996;&#x9801;&#xFF0C;&#x6574;&#x5408;&#x4E09;&#x9805;&#x6838;&#x5FC3;&#x80FD;&#x529B;&#x3002;</p><span class="path">/draft/home/v1/</span></a>
    <a class="card" href="/draft/activities/v2/"><span class="tag">v2</span><h2>&#x6D3B;&#x52D5;&#x9801;&#x63D0;&#x6848;</h2><p>&#x5728;&#x6D3B;&#x52D5;&#x5831;&#x5C0E;&#x5361;&#x7247;&#x4E2D;&#x76F4;&#x63A5;&#x6574;&#x5408;&#x5C0D;&#x61C9;&#x7684;&#x6D3B;&#x52D5;&#x7167;&#x7247;&#x5165;&#x53E3;&#x3002;</p><span class="path">/draft/activities/v2/</span></a>
  </section>
  <footer>&#x6B64;&#x5340;&#x70BA;&#x8349;&#x7A3F;&#xFF0C;&#x4E0D;&#x5F71;&#x97FF;&#x6B63;&#x5F0F;&#x7DB2;&#x7AD9;&#x3002;</footer>
</main></body>
</html>`;

await writeFile(homepagePath, selectorPage, 'utf8');
console.log(`Draft proposal build prepared for ${previewBase}/`);
