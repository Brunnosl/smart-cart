import { loadEnv } from 'vite';

const env = { ...loadEnv('production', process.cwd(), ''), ...process.env };
const base = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!base || !key) throw new Error('Missing public Supabase configuration.');
const headers = { apikey: key };
for (const path of ['/auth/v1/health', '/auth/v1/settings']) {
  try {
    const response = await fetch(new URL(path, base), { headers, signal: AbortSignal.timeout(15000) });
    console.log(`${path}: HTTP ${response.status}`);
    if (!response.ok) { process.exitCode = 1; continue; }
    if (path.endsWith('/settings')) {
      const data = await response.json();
      console.log(JSON.stringify({ emailEnabled: data.external?.email, googleEnabled: data.external?.google,
        signupDisabled: data.disable_signup, emailAutoconfirm: data.mailer_autoconfirm }));
    }
  } catch (error) {
    console.error(`${path}: ${error.message}`);
    process.exitCode = 1;
  }
}
console.log('Read-only availability check; does not validate RLS, migrations, SMTP delivery or user sessions.');
