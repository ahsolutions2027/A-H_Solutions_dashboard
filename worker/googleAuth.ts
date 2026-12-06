import { importPKCS8, SignJWT } from 'jose';
import { z } from 'zod';
import { emulatorOrigin, type Env } from './environment';

const serviceAccountSchema = z.object({ project_id: z.string(), client_email: z.email(), private_key: z.string() });
let tokenCache: { key: string; token: string; expiresAt: number } | undefined;

/** Google access token for the Identity Toolkit API (creating field sign-in accounts). Records themselves live in D1. */
export async function serviceToken(env: Env, scope: 'identitytoolkit' = 'identitytoolkit'): Promise<string> {
  if (emulatorOrigin(env, 'auth')) return 'owner';
  const account = serviceAccountSchema.parse(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT ?? '{}'));
  if (account.project_id !== env.FIREBASE_PROJECT_ID) throw new Error('Firebase project mismatch.');
  const keyId = account.client_email + ':' + scope;
  if (tokenCache?.key === keyId && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token;

  const key = await importPKCS8(account.private_key, 'RS256');
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/' + scope })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(account.client_email).setSubject(account.client_email)
    .setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('1h').sign(key);
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!response.ok) throw new Error('Google authentication failed.');
  const data = z.object({ access_token: z.string(), expires_in: z.number() }).parse(await response.json());
  tokenCache = { key: keyId, token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

