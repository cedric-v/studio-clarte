import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  decryptVault,
  encryptSecret,
  maskKey,
  maskVault,
  readEncryptedVault,
  readVaultDisplay,
  writeSecrets,
} from '../src/lib/vault';

function fakeKv() {
  const store = new Map<string, string>();
  return {
    store,
    kv: {
      get: async (k: string) => store.get(k) ?? null,
      put: async (k: string, v: string) => void store.set(k, v),
      delete: async (k: string) => void store.delete(k),
      list: async () => ({ keys: [], list_complete: true }),
    },
  };
}
// Valeurs factices à faible entropie (évite les faux positifs gitleaks).
const FAKE = 'sk-' + 'x'.repeat(12) + '1234';
const MASTER = 'a-master-key-of-at-least-16-chars';
const envWith = (kv: unknown, master: string | undefined = MASTER) => ({ KV: kv, VAULT_MASTER_KEY: master }) as never;

describe('chiffrement AES-GCM', () => {
  it('fait un aller-retour', async () => {
    const env = envWith(undefined);
    expect(await decryptSecret(env, await encryptSecret(env, 'sk-' + 'd'.repeat(8)))).toBe('sk-' + 'd'.repeat(8));
  });
  it('produit un chiffré différent à chaque appel (IV aléatoire) et sans le clair', async () => {
    const env = envWith(undefined);
    const a = await encryptSecret(env, 'sk-' + 'd'.repeat(8));
    const b = await encryptSecret(env, 'sk-' + 'd'.repeat(8));
    expect(a).not.toBe(b);
    expect(a).not.toContain('dddddddd');
  });
  it('échoue avec une autre clé maître', async () => {
    const token = await encryptSecret(envWith(undefined), 'x');
    await expect(decryptSecret(envWith(undefined, 'another-master-key-16-chars'), token)).rejects.toThrow();
  });
  it('échoue si le blob est altéré ou trop court', async () => {
    const env = envWith(undefined);
    const token = await encryptSecret(env, 'valeur');
    const bytes = Buffer.from(token, 'base64');
    bytes[bytes.length - 1] ^= 0xff;
    await expect(decryptSecret(env, bytes.toString('base64'))).rejects.toThrow();
    await expect(decryptSecret(env, Buffer.from('court').toString('base64'))).rejects.toThrow('Invalid encrypted blob');
  });
  it('refuse de chiffrer sans VAULT_MASTER_KEY', async () => {
    await expect(encryptSecret(envWith(undefined, ''), 'x')).rejects.toThrow('VAULT_MASTER_KEY');
  });
});

describe('masquage', () => {
  it('ne laisse voir que 3 + 4 caractères', () => expect(maskKey(FAKE)).toBe('sk-••••••••1234'));
  it('masque entièrement les clés courtes', () => expect(maskKey('abcd1234')).toBe('••••••••1234'));
  it('gère la valeur vide', () => {
    expect(maskKey('')).toBe('');
    expect(maskVault({ A: FAKE, B: '' })).toEqual({ A: 'sk-••••••••1234', B: '' });
  });
});

describe('coffre KV (write-only)', () => {
  it('ne stocke jamais le clair et n’expose que la version masquée', async () => {
    const { kv, store } = fakeKv();
    const env = envWith(kv);
    const display = await writeSecrets(env, 'site1', { OPENAI_API_KEY: FAKE });
    expect(display.OPENAI_API_KEY).toBe('sk-••••••••1234');
    expect(store.get('vault:site1')).not.toContain('xxxxxxxxxxxx');
    expect((await readVaultDisplay(env, 'site1')).OPENAI_API_KEY).toBe('sk-••••••••1234');
    expect((await decryptVault(env, 'site1')).OPENAI_API_KEY).toBe(FAKE);
  });
  it('met à jour partiellement et ignore les valeurs vides', async () => {
    const { kv } = fakeKv();
    const env = envWith(kv);
    await writeSecrets(env, 's', { OPENAI_API_KEY: 'sk-' + 'a'.repeat(10) });
    await writeSecrets(env, 's', { GEMINI_API_KEY: 'gm-' + 'b'.repeat(10), OPENAI_API_KEY: '' });
    const vault = await decryptVault(env, 's');
    expect(vault).toEqual({ OPENAI_API_KEY: 'sk-' + 'a'.repeat(10), GEMINI_API_KEY: 'gm-' + 'b'.repeat(10) });
  });
  it('isole les sites entre eux', async () => {
    const { kv } = fakeKv();
    const env = envWith(kv);
    await writeSecrets(env, 'a', { OPENAI_API_KEY: 'sk-' + 'c'.repeat(10) });
    expect(await readEncryptedVault(env, 'b')).toEqual({});
  });
  it('renvoie un coffre vide si le KV est absent ou corrompu', async () => {
    expect(await readEncryptedVault(envWith(undefined), 's')).toEqual({});
    const { kv, store } = fakeKv();
    store.set('vault:s', '{pas du json');
    expect(await readEncryptedVault(envWith(kv), 's')).toEqual({});
  });
});
