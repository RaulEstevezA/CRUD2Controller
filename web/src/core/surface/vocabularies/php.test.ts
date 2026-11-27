/**
 * Tests of the PHP vocabulary: Doctrine repositories inherit their finders, bound to the entity the
 * docblock names.
 */
import { describe, expect, it } from 'vitest'
import { phpReader } from '../../importers/code/php.ts'
import { buildSurface } from '../build.ts'
import { PHP_VOCABULARY } from './php.ts'

function surface(text: string) {
  const result = phpReader.read(text)
  if (!result.ok) throw new Error(result.error.code)
  return buildSurface([result.file], PHP_VOCABULARY)
}

describe('PHP_VOCABULARY', () => {
  it('gives a Symfony Doctrine repository the finders of EntityRepository, bound to its entity', () => {
    const [products] = surface(`<?php
/** @extends ServiceEntityRepository<Product> */
class ProductRepository extends ServiceEntityRepository
{
    public function findOneBySku(string $sku): ?Product { return null; }
}`).components
    expect(products).toMatchObject({ role: 'repository', signal: { kind: 'framework', base: 'ServiceEntityRepository' } })
    expect(products.operations.map((operation) => `${operation.name}: ${operation.returnsText}`)).toEqual([
      'findOneBySku: ?Product',
      'find: Product?',
      'findAll: array<Product>',
      'findBy: array<Product>',
      'findOneBy: Product?',
      'count: int',
    ])
  })

  it('finds Laravel repositories and services by their name', () => {
    const { components, types } = surface(`<?php
class ProductService { public function __construct(private ProductRepository $products) {} public function get(int $id): Product { } }
class Product extends Model { protected $fillable = ['sku']; }`)
    expect(components.map((component) => [component.name, component.role])).toEqual([['ProductService', 'service']])
    expect(types.map((type) => type.name)).toEqual(['Product'])
  })
})
