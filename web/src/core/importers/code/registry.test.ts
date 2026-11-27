/**
 * Tests of the language registry: every language is recognized from its own code, and a set of files
 * becomes one surface.
 */
import { describe, expect, it } from 'vitest'
import { detectLanguage, LANGUAGES, readSurface } from './registry.ts'

const SAMPLES: Record<string, string> = {
  python: 'from app.models import Product\n\nclass ProductService:\n    def get(self, product_id: int) -> Product: ...\n',
  typescript:
    "import { Product } from './product'\n\nexport class ProductService {\n  get(id: number): Promise<Product> { return null! }\n}\n",
  java: 'package app;\n\npublic class ProductService {\n    public Product get(Long id) { return null; }\n}\n',
  csharp: 'using System;\n\nnamespace App;\n\npublic class ProductService\n{\n    public Product Get(int id) => null!;\n}\n',
  php: '<?php\n\nnamespace App;\n\nclass ProductService\n{\n    public function get(int $id): Product {}\n}\n',
}

describe('the language registry', () => {
  it('has a reader and a vocabulary of the same language for each of the five', () => {
    expect(LANGUAGES.map((language) => language.id)).toEqual(['python', 'typescript', 'java', 'csharp', 'php'])
    for (const language of LANGUAGES) expect([language.reader.id, language.vocabulary.language]).toEqual([language.id, language.id])
  })

  it('recognizes each language from its own code, and no other', () => {
    for (const [id, text] of Object.entries(SAMPLES)) expect(detectLanguage(text)?.id).toBe(id)
    expect(detectLanguage('Just some notes about products.')).toBeNull()
  })

  it('reads the files of a project into one surface, skipping those without declarations', () => {
    const result = readSurface([
      { name: 'app/__init__.py', text: '' },
      {
        name: 'app/repository.py',
        text: 'class ProductRepository(Protocol):\n    def find_by_id(self, product_id: int) -> Product | None: ...\n',
      },
      { name: 'app/service.py', text: SAMPLES.python },
    ])
    expect(result.ok && result.surface.components.map((component) => component.name)).toEqual(['ProductRepository', 'ProductService'])
    // Where each one lives, to import it from the controllers
    expect(result.ok && result.surface.locations.ProductRepository).toEqual({ module: '', file: 'app/repository.py' })
  })

  it('says which file cannot be read, and when no language is recognized', () => {
    expect(readSurface([{ name: 'a.py', text: 'class A:\n    x = "open\n' }], 'python')).toMatchObject({
      ok: false,
      error: { code: 'unterminatedString' },
      source: 'a.py',
    })
    expect(readSurface([{ text: 'hello' }])).toEqual({ ok: false, error: { code: 'unknownLanguage' } })
  })
})
