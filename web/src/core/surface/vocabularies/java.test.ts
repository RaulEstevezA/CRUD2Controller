/**
 * Tests of the Java vocabulary: Spring Data and Panache repositories get the operations of their interfaces.
 */
import { describe, expect, it } from 'vitest'
import { javaReader } from '../../importers/code/java.ts'
import { buildSurface } from '../build.ts'
import { JAVA_VOCABULARY } from './java.ts'

function component(text: string) {
  const result = javaReader.read(text)
  if (!result.ok) throw new Error(result.error.code)
  return buildSurface([result.file], JAVA_VOCABULARY).components[0]
}

const signatures = (text: string) =>
  component(text).operations.map(
    (operation) => `${operation.name}(${operation.parameters.map((parameter) => parameter.typeText).join(', ')}): ${operation.returnsText}`,
  )

describe('JAVA_VOCABULARY', () => {
  it('gives a JpaRepository the operations of every layer, the List ones first', () => {
    const operations = signatures(
      'public interface ProductRepository extends JpaRepository<Product, Long> { Optional<Product> findBySku(String sku); }',
    )
    expect(operations).toEqual(
      expect.arrayContaining([
        'findBySku(String): Optional<Product>',
        'save(Product): Product',
        'findById(Long): Optional<Product>',
        'findAll(): List<Product>',
        'findAll(Sort): List<Product>',
        'findAll(Pageable): Page<Product>',
        'deleteById(Long): void',
        'saveAndFlush(Product): Product',
      ]),
    )
    expect(operations).not.toContain('findAll(): Iterable<Product>')
    expect(operations.filter((operation) => operation.startsWith('findAll('))).toHaveLength(3)
  })

  it('keys a PanacheRepository by a Long', () => {
    expect(signatures('public class OrderRepository implements PanacheRepository<Order> {}')).toContain('findById(Long): Order')
  })

  it('takes Spring stereotypes and plain names as roles', () => {
    expect(component('@Service public class Billing {}')).toMatchObject({
      role: 'service',
      signal: { kind: 'annotation', annotation: 'Service' },
    })
    expect(component('public interface CustomerRepository { void delete(Customer customer); }')).toMatchObject({
      role: 'repository',
      signal: { kind: 'name', suffix: 'Repository' },
    })
  })
})
