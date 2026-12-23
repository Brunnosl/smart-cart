import { loadEnv } from 'vite';

const env = { ...loadEnv('production', process.cwd(), ''), ...process.env };
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY before building.');
const parsed = new URL(url);
if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
  throw new Error('The production Supabase URL must use HTTPS.');
}
let role;
try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; } catch { /* Modern keys are opaque. */ }
if (key.startsWith('sb_secret_') || role === 'service_role') {
  throw new Error('A privileged Supabase key must never be included in the browser bundle.');
}
if (!key.startsWith('sb_publishable_') && role !== 'anon') {
  throw new Error('Provide a Supabase publishable key or legacy anon JWT.');
}
console.log('Build environment: public Supabase configuration validated.');
