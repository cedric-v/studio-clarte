import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../src/lib/markdown-lite';

describe('renderMarkdown (anti-XSS)', () => {
  it('échappe le HTML brut', () => {
    const html = renderMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
  });
  it('neutralise les URL javascript: dans les liens et images', () => {
    expect(renderMarkdown('[clic](javascript:alert(1))')).toContain('href="#"');
    expect(renderMarkdown('![x](javascript:alert(1))')).toContain('src="#"');
  });
  it('autorise https, mailto, ancres et chemins relatifs', () => {
    expect(renderMarkdown('[a](https://exemple.ch)')).toContain('href="https://exemple.ch"');
    expect(renderMarkdown('[a](mailto:a@b.ch)')).toContain('href="mailto:a@b.ch"');
    expect(renderMarkdown('[a](/page)')).toContain('href="/page"');
  });
  it('ajoute rel=noopener sur les liens externes', () =>
    expect(renderMarkdown('[a](https://exemple.ch)')).toContain('rel="noopener noreferrer"'));
  it('rend titres, listes, gras et code', () => {
    const html = renderMarkdown('# Titre\n\n- un\n- deux\n\n**gras** et `code`');
    expect(html).toContain('<h2>Titre</h2>');
    expect(html).toContain('<ul><li>un</li><li>deux</li></ul>');
    expect(html).toContain('<strong>gras</strong>');
    expect(html).toContain('<code class="inline-code">code</code>');
  });
});
