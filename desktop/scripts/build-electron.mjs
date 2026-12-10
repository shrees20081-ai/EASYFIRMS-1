import { execSync } from 'child_process';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopRoot, '..');
const require = createRequire(import.meta.url);

function loadEsbuild() {
  const candidates = [
    path.join(desktopRoot, 'node_modules', 'esbuild'),
    path.join(repoRoot, 'node_modules', 'esbuild'),
    'esbuild',
  ];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {
      // try next
    }
  }
  throw new Error('Could not resolve esbuild from desktop/node_modules or root node_modules.');
}

async function main() {
  // 1. Ensure web frontend dist exists
  const rootDistDir = path.join(repoRoot, 'dist');
  if (!fs.existsSync(path.join(rootDistDir, 'index.html'))) {
    console.log('Building EASYFIRMS frontend assets (dist/)...');
    execSync('npm run build', { cwd: repoRoot, stdio: 'inherit' });
  }

  // 2. Generate .ico, .icns, and .png desktop icon assets
  execSync('node scripts/generate-icons.mjs', { cwd: desktopRoot, stdio: 'inherit' });

  // 3. Copy web dist & migration SQL into desktop bundle directories
  const appDistDir = path.join(desktopRoot, 'app-dist');
  fs.rmSync(appDistDir, { recursive: true, force: true });
  fs.cpSync(rootDistDir, appDistDir, { recursive: true, force: true });

  const migrationSrc = path.join(repoRoot, 'cloudflare', 'migrations', '0001_initial.sql');
  const migrationDest = path.join(desktopRoot, 'cloudflare', 'migrations', '0001_initial.sql');
  fs.mkdirSync(path.dirname(migrationDest), { recursive: true });
  fs.copyFileSync(migrationSrc, migrationDest);

  // 4. Bundle Electron main, preload, and optional embedded Express backend
  const outDir = path.join(desktopRoot, 'dist-electron');
  fs.mkdirSync(outDir, { recursive: true });

  const esbuild = loadEsbuild();

  await esbuild.build({
    entryPoints: [path.join(desktopRoot, 'src', 'main.ts')],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    outfile: path.join(outDir, 'main.cjs'),
    external: ['electron', 'better-sqlite3'],
  });

  await esbuild.build({
    entryPoints: [path.join(desktopRoot, 'src', 'preload.ts')],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    outfile: path.join(outDir, 'preload.cjs'),
    external: ['electron'],
  });

  await esbuild.build({
    entryPoints: [path.join(repoRoot, 'server', 'app.ts')],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    outfile: path.join(outDir, 'embedded-server.cjs'),
    external: ['better-sqlite3'],
  });

  console.log('EASYFIRMS Desktop build artifacts compiled to desktop/dist-electron/ and desktop/app-dist/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
