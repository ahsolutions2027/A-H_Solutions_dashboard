import { type ModuleInput } from '../shared/modules';
import { emulatorOrigin, type Env } from './environment';
import { serviceToken } from './googleAuth';
import { HttpError } from './http';

function identityOrigin(env: Env) {
  const emulator = emulatorOrigin(env, 'auth');
  return emulator ? emulator + '/identitytoolkit.googleapis.com/v1' : 'https://identitytoolkit.googleapis.com/v1';
}

export async function provisionFieldIdentity(env: Env, input: ModuleInput<'credentials'>, uid: string) {
  const root = `${identityOrigin(env)}/projects/${env.FIREBASE_PROJECT_ID}/accounts`;
  const token = await serviceToken(env);
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
  const result = await fetch(root, {
    method: 'POST', headers, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      localId: uid, email: input.email, displayName: input.title,
      password: crypto.randomUUID() + crypto.randomUUID(),
    }),
  });
  if (result.ok) {
    const { localId } = await result.json<{ localId: string }>();
    if (localId !== uid) throw new Error('Identity service returned a different account.');
    return;
  }
  const duplicate = await result.json<{ error?: { message?: string } }>().catch(() => null);
  if (!['EMAIL_EXISTS', 'DUPLICATE_LOCAL_ID'].includes(duplicate?.error?.message ?? '')) {
    throw new HttpError(503, 'The field identity could not be created. Retry provisioning.');
  }
  const lookup = await fetch(root + ':lookup', {
    method: 'POST', headers, signal: AbortSignal.timeout(8000), body: JSON.stringify({ localId: [uid] }),
  });
  if (!lookup.ok) throw new HttpError(503, 'The existing identity could not be checked.');
  const { users } = await lookup.json<{ users?: { localId: string; email?: string }[] }>();
  if (!users?.some(user => user.localId === uid && user.email?.toLowerCase() === input.email)) {
    throw new HttpError(409, 'This email already belongs to a different Firebase account.');
  }
}
