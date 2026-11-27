/**
 * The examples are read and analysed as the interface shows them: they must stay readable, and show
 * what each one is meant to show.
 */
import { describe, expect, it } from 'vitest'
import { readCrud } from '../app/crudInput.ts'
import { EXAMPLES } from './index.ts'

function analysis(id: string) {
  const example = EXAMPLES.find((item) => item.id === id)!
  const read = readCrud({ text: example.text, language: 'auto', objects: example.objects ?? '' })
  if (read.state !== 'read' || !read.analysis) throw new Error(`${id} not read`)
  expect(read.language).toBe(example.language)
  return read.analysis
}

describe('examples', () => {
  it('shop: a Spring Data repository and a service, with an operation of its own', () => {
    const { components } = analysis('shop')
    expect(components.map(({ component }) => component.name)).toEqual(['ProductRepository', 'ProductService'])
    const service = components[1].operations.map((operation) => `${operation.operation.name} ${operation.kind} ${operation.confidence}`)
    expect(service).toContain('archiveProduct custom none')
    expect(service).toContain('listProductsByCategoryId listByParent probable')
  })

  it('library: protocols and services in Python, with something to review', () => {
    const result = analysis('library')
    expect(result.pending).toBeGreaterThan(0)
  })

  it('shop: its objects relate to the product, with one field of the response left for review', () => {
    const example = EXAMPLES.find((item) => item.id === 'shop')!
    const read = readCrud({ text: example.text, language: 'java', objects: example.objects! })
    if (read.state !== 'read' || read.objects.state !== 'read') throw new Error('objects not read')
    expect(read.objects.matches.map((match) => [match.object.name, match.direction, match.component])).toEqual([
      ['CreateProductRequest', 'in', 'ProductRepository'],
      ['ProductResponse', 'out', 'ProductRepository'],
    ])
    expect(read.objects.matches[1].fields.filter((field) => field.target === null).map((field) => field.field)).toEqual(['displayPrice'])
  })
})
