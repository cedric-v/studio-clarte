import { describe, expect, it } from 'vitest';
import { AI_PROVIDERS, DEFAULT_MODEL_ID, DEFAULT_PROVIDER_ID, getAiProvider, modelSupportsJsonMode } from '../src/lib/ai';

describe('fournisseurs IA', () => {
  it('le fournisseur et le modèle par défaut existent', () => {
    const provider = getAiProvider(DEFAULT_PROVIDER_ID);
    expect(provider).toBeDefined();
    expect(provider!.models.some((m) => m.id === DEFAULT_MODEL_ID)).toBe(true);
  });
  it('les identifiants de fournisseurs sont uniques', () => {
    const ids = AI_PROVIDERS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('retourne undefined pour un fournisseur inconnu', () => expect(getAiProvider('inconnu')).toBeUndefined());
  it('le mode JSON est activé par défaut pour un modèle libre', () => {
    const provider = getAiProvider(DEFAULT_PROVIDER_ID)!;
    expect(modelSupportsJsonMode(provider, 'modele-libre-inconnu')).toBe(true);
  });
});
