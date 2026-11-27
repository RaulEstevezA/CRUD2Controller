/**
 * Tests of how the resource of a component and its key are found.
 */
import { describe, expect, it } from 'vitest'
import { javaReader } from '../importers/code/java.ts'
import { buildSurface } from '../surface/build.ts'
import { JAVA_VOCABULARY } from '../surface/vocabularies/java.ts'
import { resourceOf } from './resource.ts'

function resources(text: string) {
  const result = javaReader.read(text)
  if (!result.ok) throw new Error(result.error.code)
  const surface = buildSurface([result.file], JAVA_VOCABULARY)
  return surface.components.map((component) => resourceOf(component, surface.types))
}

const ENTITY = '@Entity class Product { @Id @GeneratedValue Long id; String sku; }'

describe('resourceOf', () => {
  it('takes the resource and the key type from the framework interface, and the key field from the entity', () => {
    const [repository] = resources(`${ENTITY}\ninterface Catalogue extends JpaRepository<Product, Long> {}`)
    expect(repository).toMatchObject({
      name: 'Product',
      confidence: 'exact',
      reason: 'framework',
      key: { fields: ['id'], confidence: 'exact', reason: 'annotation' },
    })
    expect(repository?.type?.name).toBe('Product')
  })

  it('takes the resource from what the operations return, preferring the entity to its DTO', () => {
    const [service] = resources(
      `${ENTITY}\nrecord ProductRead(Long id, String sku) {}\nclass ProductService { public ProductRead get(Long id) { return null; } }`,
    )
    expect(service).toMatchObject({
      name: 'Product',
      confidence: 'probable',
      reason: 'returns',
      key: { fields: ['id'], reason: 'annotation' },
    })
  })

  it('takes the resource from the name, and is sure only when its type was read', () => {
    const [known, unknown] = resources(`class Order { Long orderId; }\nclass OrderService {}\nclass InvoiceService {}`)
    expect(known).toMatchObject({
      name: 'Order',
      confidence: 'probable',
      reason: 'name',
      key: { fields: ['orderId'], confidence: 'probable', reason: 'name' },
    })
    expect(unknown).toMatchObject({ name: 'Invoice', type: null, confidence: 'review', key: null })
  })

  it('finds no resource for a component whose name says only its role', () => {
    expect(resources('@Service class Service { public void run() {} }')).toEqual([null])
  })
})
