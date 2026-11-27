/**
 * Tests of the CRUD input: what is read from a pasted text, with the language chosen or detected.
 */
import { describe, expect, it } from 'vitest'
import { EMPTY_INPUT, languageOfName, readCrud } from './crudInput.ts'

const JAVA = 'package app;\n\npublic interface ProductRepository extends JpaRepository<Product, Long> {}\n'

describe('readCrud', () => {
  it('waits for a text without calling it an error', () => {
    expect(readCrud(EMPTY_INPUT)).toEqual({ state: 'empty' })
    expect(readCrud({ text: '  \n', language: 'java' })).toEqual({ state: 'empty' })
  })

  it('detects the language and analyses what it reads', () => {
    const read = readCrud({ text: JAVA, language: 'auto' })
    expect(read.state === 'read' && [read.language, read.analysis?.components.map(({ component }) => component.name)]).toEqual([
      'java',
      ['ProductRepository'],
    ])
  })

  it('keeps the language the user chose, and says when none is recognized', () => {
    const chosen = readCrud({ text: JAVA, language: 'csharp' })
    expect(chosen.state === 'read' && chosen.language).toBe('csharp')
    const unknown = readCrud({ text: 'Some notes', language: 'auto' })
    expect(unknown.state === 'read' && unknown.result).toEqual({ ok: false, error: { code: 'unknownLanguage' } })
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
