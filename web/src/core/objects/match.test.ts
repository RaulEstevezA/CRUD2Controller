/**
 * Tests of how outside objects are related to the components and their fields (decision 7).
 */
import { describe, expect, it } from 'vitest'
import { analyzeSurface } from '../analysis/analyze.ts'
import { readSurface } from '../importers/code/registry.ts'
import { javaReader } from '../importers/code/java.ts'
import { directionOf, matchObjects } from './match.ts'

const CRUD =
  '@Entity class Product { @Id Long id; String sku; java.time.Instant createdAt; }\ninterface ProductRepository extends JpaRepository<Product, Long> {}'

function match(objects: string) {
  const crud = readSurface([{ text: CRUD }], 'java')
  if (!crud.ok) throw new Error('crud not read')
  const read = javaReader.read(objects)
  if (!read.ok) throw new Error('objects not read')
  return matchObjects(read.file.types, analyzeSurface(crud.surface))
}

describe('matchObjects', () => {
  it('says the direction of an object by the end of its name', () => {
    expect(['CreateProductRequest', 'ProductInput', 'ProductResponse', 'ProductView'].map(directionOf)).toEqual(['in', 'in', 'out', 'both'])
  })

  it('relates a request and a response to the component of their resource, field by field', () => {
    const [request, response] = match(
      'record CreateProductRequest(String sku) {}\nrecord ProductResponse(Long id, String sku, String created_at, String label) {}',
    )
    expect(request).toMatchObject({
      direction: 'in',
      component: 'ProductRepository',
      confidence: 'exact',
      fields: [{ field: 'sku', target: 'sku', confidence: 'exact' }],
    })
    expect(response.fields).toEqual([
      { field: 'id', target: 'id', confidence: 'exact' },
      { field: 'sku', target: 'sku', confidence: 'exact' },
      { field: 'created_at', target: 'createdAt', confidence: 'exact' },
      { field: 'label', target: null, confidence: 'review' },
    ])
  })

  it('leaves for review two objects of the same direction for one resource, and has no match for others', () => {
    const matches = match('record ProductRequest(String sku) {}\nrecord ProductCommand(String sku) {}\nrecord InvoiceResponse(Long id) {}')
    expect(matches.map((item) => [item.object.name, item.component, item.confidence])).toEqual([
      ['ProductRequest', 'ProductRepository', 'review'],
      ['ProductCommand', 'ProductRepository', 'review'],
      ['InvoiceResponse', null, 'none'],
    ])
  })
})
