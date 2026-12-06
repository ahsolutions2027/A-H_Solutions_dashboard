import { loadEnv } from 'vite';

const env = loadEnv('production', process.cwd());
const required = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID'];
const missing = required.filter(key => !env[key]?.trim());
if (missing.length || env.VITE_FIREBASE_PROJECT_ID?.startsWith('demo-') || env.VITE_AUTH_EMULATOR) {
  console.error('Deployment requires production Firebase web settings and a non-demo project. Clear VITE_AUTH_EMULATOR.');
  if (missing.length) console.error('Missing variables: ' + missing.join(', '));
  process.exitCode = 1;
}
