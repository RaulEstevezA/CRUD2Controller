/**
 * Tests of the CRUD input: what is read from a pasted text, with the language chosen or detected.
 */
import { describe, expect, it } from 'vitest'
import { convertedObjects, EMPTY_INPUT, languageOfName, pendingObjects, readCrud } from './crudInput.ts'

const JAVA = 'package app;\n\npublic interface ProductRepository extends JpaRepository<Product, Long> {}\n'

describe('readCrud', () => {
  it('waits for a text without calling it an error', () => {
    expect(readCrud(EMPTY_INPUT)).toEqual({ state: 'empty' })
    expect(readCrud({ text: '  \n', language: 'java', objects: '' })).toEqual({ state: 'empty' })
  })

  it('detects the language and analyses what it reads', () => {
    const read = readCrud({ text: JAVA, language: 'auto', objects: '' })
    expect(read.state === 'read' && [read.language, read.analysis?.components.map(({ component }) => component.name)]).toEqual([
      'java',
      ['ProductRepository'],
    ])
  })

  it('keeps the language the user chose, and says when none is recognized', () => {
    const chosen = readCrud({ text: JAVA, language: 'csharp', objects: '' })
    expect(chosen.state === 'read' && chosen.language).toBe('csharp')
    const unknown = readCrud({ text: 'Some notes', language: 'auto', objects: '' })
    expect(unknown.state === 'read' && unknown.result).toEqual({ ok: false, error: { code: 'unknownLanguage' } })
  })

  it('reads the objects in the language of the CRUD and counts those that wait for review', () => {
    const read = readCrud({
      text: JAVA,
      language: 'auto',
      objects: 'record ProductRequest(String sku) {}\nrecord ProductResponse(Long id) {}',
    })
    if (read.state !== 'read' || read.objects.state !== 'read') throw new Error('not read')
    expect(read.objects.matches.map((match) => [match.object.name, match.component])).toEqual([
      ['ProductRequest', 'ProductRepository'],
      ['ProductResponse', 'ProductRepository'],
    ])
    // The entity Product was not given, so no field can be checked
    expect(pendingObjects(read.objects)).toBe(2)
    const broken = readCrud({ text: JAVA, language: 'auto', objects: 'class A { String s = "open; }' })
    expect(broken.state === 'read' && broken.objects.state).toBe('error')
  })

  it("reads Mapper's conversions, and takes the objects they convert as resolved", () => {
    const read = readCrud({
      text: JAVA,
      language: 'auto',
      objects: 'record ProductRequest(String sku) {}\nrecord ProductResponse(Long id) {}',
      mapper: 'final class ProductMapper { static Product toProduct(ProductRequest r) { return null; } }',
    })
    if (read.state !== 'read' || read.mapper.state !== 'read') throw new Error('not read')
    expect(read.mapper.conversions.map((conversion) => `${conversion.from} -> ${conversion.to}`)).toEqual(['ProductRequest -> Product'])
    const converted = convertedObjects(read)
    expect([...converted]).toEqual(['ProductRequest'])
    expect(pendingObjects(read.objects, converted)).toBe(1)
  })

  it('tells the language of a file by its extension', () => {
    expect(['service.py', 'Repo.java', 'user.service.ts', 'Product.cs', 'Product.php', 'notes.txt'].map(languageOfName)).toEqual([
      'python',
      'java',
      'typescript',
      'csharp',
      'php',
      null,
    ])
  })
})
