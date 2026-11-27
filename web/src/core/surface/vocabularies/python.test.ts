/**
 * Tests of the Python vocabulary: Django managers inherit their queries; other repositories go by name.
 */
import { describe, expect, it } from 'vitest'
import { pythonReader } from '../../importers/code/python.ts'
import { buildSurface } from '../build.ts'
import { PYTHON_VOCABULARY } from './python.ts'

function surface(text: string) {
  const result = pythonReader.read(text)
  if (!result.ok) throw new Error(result.error.code)
  return buildSurface([result.file], PYTHON_VOCABULARY)
}

describe('PYTHON_VOCABULARY', () => {
  it('gives a custom Django manager the queries of Manager, written as Python writes them', () => {
    const [manager] = surface(
      'class ProductManager(models.Manager[Product]):\n    def published(self) -> QuerySet[Product]: ...\n',
    ).components
    expect(manager).toMatchObject({ role: 'repository', signal: { kind: 'framework', base: 'Manager' } })
    expect(manager.operations[0]).toMatchObject({ name: 'published', origin: 'declared' })
    expect(manager.operations.find((operation) => operation.name === 'filter')).toMatchObject({ returnsText: 'QuerySet[Product]' })
    expect(manager.operations.find((operation) => operation.name === 'aget')).toMatchObject({
      async: true,
      returnsText: 'Awaitable[Product]',
    })
  })

  it('finds protocol repositories and services by their name', () => {
    const { components, types } = surface(`
class ProductRepository(Protocol):
    def find_by_id(self, product_id: int) -> Product | None: ...

class ProductService:
    def __init__(self, products: ProductRepository) -> None: ...
    def get_product(self, product_id: int) -> ProductRead: ...

class ProductRead(BaseModel):
    id: int
`)
    expect(
      components.map((component) => [component.name, component.role, component.operations.map((operation) => operation.name)]),
    ).toEqual([
      ['ProductRepository', 'repository', ['find_by_id']],
      ['ProductService', 'service', ['get_product']],
    ])
    expect(types.map((type) => type.name)).toEqual(['ProductRead'])
  })
})
