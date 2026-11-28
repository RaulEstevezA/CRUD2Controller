/**
 * Tests of the crud-contract of DB2CRUD: how it is read, and what it changes in the analysis of the code.
 */
import { describe, expect, it } from 'vitest'
import { analyzeSurface } from '../../analysis/analyze.ts'
import { readSurface } from '../code/registry.ts'
import { applyCrudContract, readCrudContract } from './crudContract.ts'

const CODE = `export class Product {
  id!: number
  categoryId!: number
  name!: string
}

export class ProductService {
  async createProduct(product: Product): Promise<Product> { return product }
  async archive(id: number): Promise<void> {}
  async productsOf(categoryId: number): Promise<Product[]> { return [] }
}
`

const CONTRACT = JSON.stringify({
  format: 'crud-contract',
  version: 1,
  stack: { language: 'typescript', orm: 'typeorm' },
  services: [
    {
      name: 'ProductService',
      operations: [
        { name: 'createProduct', kind: 'create', errors: ['validation'] },
        { name: 'productsOf', kind: 'listByParent', by: ['category_id'], errors: [] },
        { name: 'removed', kind: 'delete', errors: [] },
      ],
    },
  ],
})

describe('crudContract', () => {
  it('reads the domain errors and the update style of the types, and puts them on the operations', () => {
    const contract = JSON.stringify({
      ...JSON.parse(CONTRACT),
      errors: [
        { kind: 'validation', name: 'ValidationFailedError', module: './errors.js' },
        { kind: 'other', name: 'X' },
      ],
      types: [{ name: 'Product', updates: 'patch' }],
    })
    const read = readCrudContract(contract, 'typescript')
    if (!read.ok) throw new Error('not read')
    expect(read.contract.errors).toEqual([{ kind: 'validation', name: 'ValidationFailedError', module: './errors.js' }])
    expect(read.contract.updates).toEqual({ Product: 'patch' })
    const surface = readSurface([{ text: CODE }], 'typescript')
    if (!surface.ok) throw new Error('not read')
    const { analysis } = applyCrudContract(analyzeSurface(surface.surface), read.contract)
    const create = analysis.components[0].operations.find((operation) => operation.operation.name === 'createProduct')!
    expect(create.errors).toEqual([{ kind: 'validation', name: 'ValidationFailedError', module: './errors.js' }])
  })

  it('reads a contract of version 1 for the language of the code, and refuses anything else', () => {
    expect(readCrudContract(CONTRACT, 'typescript')).toMatchObject({ ok: true, contract: { language: 'typescript' } })
    expect(readCrudContract('{', 'typescript')).toEqual({ ok: false, error: 'notJson' })
    expect(readCrudContract('{"format": "openapi"}', 'typescript')).toEqual({ ok: false, error: 'notContract' })
    expect(readCrudContract(CONTRACT.replace('"version":1', '"version":2'), 'typescript')).toEqual({ ok: false, error: 'newerVersion' })
    expect(readCrudContract(CONTRACT, 'java')).toEqual({ ok: false, error: 'language', language: 'typescript' })
  })

  it('makes the operations it lists exact, with its kind and its fields named as the entity names them', () => {
    const read = readSurface([{ text: CODE }], 'typescript')
    if (!read.ok) throw new Error('not read')
    const analysis = analyzeSurface(read.surface)
    const contract = readCrudContract(CONTRACT, 'typescript')
    if (!contract.ok) throw new Error('not read')
    const { analysis: applied, matched } = applyCrudContract(analysis, contract.contract)
    expect(matched).toBe(2)
    const operations = applied.components[0].operations.map((operation) => [
      operation.operation.name,
      operation.kind,
      operation.confidence,
      operation.by,
    ])
    expect(operations).toEqual([
      ['createProduct', 'create', 'exact', undefined],
      // The code alone does not say what `archive` is: the contract does not list it, so it is kept
      ['archive', 'custom', 'none', undefined],
      ['productsOf', 'listByParent', 'exact', ['categoryId']],
    ])
    expect(applied.components[0].operations[0].reasons).toEqual([{ code: 'contract' }])
  })

  it('takes the entity, the key and the fields of by as sure when the contract says them', () => {
    const read = readSurface([{ text: CODE }], 'typescript')
    if (!read.ok) throw new Error('not read')
    const analysis = analyzeSurface(read.surface)
    // The fields of `by` as the entity names them win over the words of the column
    const withFields = CONTRACT.replace('"name":"ProductService",', '"name":"ProductService","entity":"Product","key":["id"],').replace(
      '"by":["category_id"]',
      '"by":["category_id"],"byFields":["categoryId"]',
    )
    const contract = readCrudContract(withFields, 'typescript')
    if (!contract.ok) throw new Error('not read')
    expect(contract.contract.services[0]).toMatchObject({ entity: 'Product', key: ['id'] })
    const { analysis: applied } = applyCrudContract(analysis, contract.contract)
    const { resource, operations } = applied.components[0]
    expect(resource).toMatchObject({ name: 'Product', confidence: 'exact', reason: 'contract' })
    expect(resource?.key).toMatchObject({ fields: ['id'], type: { name: 'number' }, confidence: 'exact', reason: 'contract' })
    expect(operations[2].by).toEqual(['categoryId'])
  })

  it('keeps the resource of the code when the contract names another entity', () => {
    const read = readSurface([{ text: CODE }], 'typescript')
    if (!read.ok) throw new Error('not read')
    const analysis = analyzeSurface(read.surface)
    const other = CONTRACT.replace('"name":"ProductService",', '"name":"ProductService","entity":"Item","key":["id"],')
    const contract = readCrudContract(other, 'typescript')
    if (!contract.ok) throw new Error('not read')
    const { analysis: applied } = applyCrudContract(analysis, contract.contract)
    expect(applied.components[0].resource).toEqual(analysis.components[0].resource)
  })
})
