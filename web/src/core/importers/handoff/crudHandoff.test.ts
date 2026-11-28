/**
 * Tests of the CRUD another tool hands over: what is accepted, that it is read once, and which files become the
 * code to read.
 */
import { describe, expect, it } from 'vitest'
import { crudOfHandoff, INCOMING_KEY, MAX_HANDOFF_SIZE, readCrudHandoff, takeIncoming } from './crudHandoff.ts'

const CONTRACT = JSON.stringify({ format: 'crud-contract', version: 1, stack: { language: 'java' }, services: [] })

const HANDOFF = {
  format: 'crud-handoff',
  version: 1,
  from: 'db2crud',
  files: [
    { path: 'src/main/java/app/Product.java', content: 'package app;\npublic class Product {}' },
    { path: 'src/main/java/app/ProductService.java', content: 'package app;\npublic class ProductService {}\n' },
    { path: 'src/test/java/app/ProductServiceTest.java', content: 'class ProductServiceTest {}' },
    { path: 'pom.xml', content: '<project/>' },
  ],
  contract: CONTRACT,
}

/** A sessionStorage of one value. */
function storage(value: string | null) {
  const items = new Map<string, string>(value === null ? [] : [[INCOMING_KEY, value]])
  return { getItem: (key: string) => items.get(key) ?? null, removeItem: (key: string) => void items.delete(key), items }
}

describe('crudHandoff', () => {
  it('reads a handoff of DB2CRUD, and refuses anything else', () => {
    expect(readCrudHandoff(JSON.stringify(HANDOFF))).toMatchObject({ from: 'db2crud', contract: CONTRACT })
    expect(readCrudHandoff('{')).toBeNull()
    expect(readCrudHandoff(JSON.stringify({ ...HANDOFF, format: 'model-handoff' }))).toBeNull()
    expect(readCrudHandoff(JSON.stringify({ ...HANDOFF, version: 2 }))).toBeNull()
    expect(readCrudHandoff(JSON.stringify({ ...HANDOFF, from: 'somewhere' }))).toBeNull()
    expect(readCrudHandoff(JSON.stringify({ ...HANDOFF, files: [{ path: 1 }] }))).toBeNull()
    expect(readCrudHandoff(' '.repeat(MAX_HANDOFF_SIZE + 1))).toBeNull()
  })

  it('takes it once: it is removed as soon as it is read', () => {
    const session = storage(JSON.stringify(HANDOFF))
    expect(takeIncoming(session)).not.toBeNull()
    expect(session.items.size).toBe(0)
    expect(takeIncoming(session)).toBeNull()
    expect(takeIncoming(storage('not json'))).toBeNull()
  })

  it('reads the sources in the language of the contract, without tests or configuration', () => {
    const handoff = readCrudHandoff(JSON.stringify(HANDOFF))!
    const { language, text } = crudOfHandoff(handoff)
    expect(language).toBe('java')
    expect(text).toBe('package app;\npublic class Product {}\n\npackage app;\npublic class ProductService {}\n')
  })

  it('leaves the language to be detected when the contract does not name one it reads', () => {
    const handoff = readCrudHandoff(JSON.stringify({ ...HANDOFF, contract: '' }))!
    expect(crudOfHandoff(handoff).language).toBeNull()
    expect(crudOfHandoff(handoff).text).toContain('ProductService')
  })
})
