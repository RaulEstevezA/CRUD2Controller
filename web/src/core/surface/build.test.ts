/**
 * Tests of the rules that turn declarations into components and operations, with a small vocabulary so they
 * do not depend on any language's.
 */
import { describe, expect, it } from 'vitest'
import type { CodeFile } from '../code/declarations.ts'
import { javaReader } from '../importers/code/java.ts'
import { typescriptReader } from '../importers/code/typescript.ts'
import { buildSurface, type Vocabulary } from './build.ts'

const VOCABULARY: Vocabulary = {
  language: 'java',
  generics: '<>',
  roleAnnotations: { Service: 'service', Repository: 'repository' },
  frameworkInterfaces: [
    {
      name: 'CrudStore',
      role: 'repository',
      typeParameters: ['T', 'ID'],
      extends: ['Store'],
      operations: [{ name: 'findById', parameters: [{ name: 'id', type: 'ID' }], returns: 'Optional<T>' }],
    },
    {
      name: 'Store',
      role: 'repository',
      typeParameters: ['T', 'ID'],
      extends: [],
      operations: [{ name: 'save', parameters: [{ name: 'entity', type: 'T' }], returns: 'T' }],
    },
  ],
}

function files(...texts: string[]): CodeFile[] {
  return texts.map((text) => {
    const result = javaReader.read(text)
    if (!result.ok) throw new Error(result.error.code)
    return result.file
  })
}

describe('buildSurface', () => {
  it('takes a role from the framework, then the annotations, then the name', () => {
    const surface = buildSurface(
      files(
        'interface Products extends CrudStore<Product, Long> {}',
        '@Repository class Orders {}',
        'class BillingService {}',
        'record ProductRead(Long id) {}',
      ),
      VOCABULARY,
    )
    expect(surface.components.map((component) => [component.name, component.role, component.signal])).toEqual([
      ['Products', 'repository', { kind: 'framework', base: 'CrudStore' }],
      ['Orders', 'repository', { kind: 'annotation', annotation: 'Repository' }],
      ['BillingService', 'service', { kind: 'name', suffix: 'Service' }],
    ])
    expect(surface.types.map((type) => type.name)).toEqual(['ProductRead'])
  })

  it('keeps what the files import, once', () => {
    const surface = buildSurface(
      files('import java.util.List;\nclass AService {}', 'import java.util.List;\nimport app.A;\nclass BService {}'),
      VOCABULARY,
    )
    expect(surface.imports).toEqual(['java.util.List', 'app.A'])
  })

  it('keeps where each imported name comes from, for the languages that import names', () => {
    const read = typescriptReader.read("import { Page, type Sort } from '../paging.js'\nexport class ProductService {}")
    if (!read.ok) throw new Error(read.error.code)
    const surface = buildSurface([{ ...read.file, name: 'src/services/product.ts' }], { ...VOCABULARY, language: 'typescript' })
    expect(surface.imported).toEqual({
      Page: { module: '../paging.js', file: 'src/services/product.ts' },
      Sort: { module: '../paging.js', file: 'src/services/product.ts' },
    })
  })

  it('gives the operations of the framework interface and its parents, bound to the generic arguments', () => {
    const [products] = buildSurface(
      files('interface Products extends CrudStore<Product, Long> { Optional<Product> findBySku(String sku); }'),
      VOCABULARY,
    ).components
    expect(products.operations.map((operation) => [operation.name, operation.origin, operation.returnsText])).toEqual([
      ['findBySku', 'declared', 'Optional<Product>'],
      ['findById', 'inherited', 'Optional<Product>'],
      ['save', 'inherited', 'Product'],
    ])
    expect(products.operations[1].parameters[0]).toMatchObject({ name: 'id', typeText: 'Long' })
  })

  it('lets a declared method take the place of the inherited one', () => {
    const [products] = buildSurface(
      files('interface Products extends CrudStore<Product, Long> { Product save(Product product); }'),
      VOCABULARY,
    ).components
    expect(products.operations.filter((operation) => operation.name === 'save')).toEqual([expect.objectContaining({ origin: 'declared' })])
  })

  it('offers only what callers can use: no constructors, static or private methods', () => {
    const [service] = buildSurface(
      files(
        '@Service class ProductService { ProductService(Products p) {} static int max() { return 1; } private void audit() {} public ProductRead get(Long id) { return null; } }',
      ),
      VOCABULARY,
    ).components
    expect(service.operations.map((operation) => operation.name)).toEqual(['get'])
  })

  it('leaves out the implementations of a component interface', () => {
    const surface = buildSurface(
      files(
        'interface CustomerRepository { Optional<Customer> findById(Long id); }',
        'class SqlCustomerRepository implements CustomerRepository {}',
      ),
      VOCABULARY,
    )
    expect(surface.components.map((component) => component.name)).toEqual(['CustomerRepository'])
    expect(surface.types).toEqual([])
  })

  it('takes a class named after a component interface, with all its methods, as its implementation', () => {
    // Python's protocols are implemented without saying so
    const surface = buildSurface(
      files(
        'interface CustomerRepository { Optional<Customer> findById(Long id); }',
        'class MemoryCustomerRepository { public Optional<Customer> findById(Long id) { return null; } }',
        'class CachedCustomerRepository { public void clear() {} }',
      ),
      VOCABULARY,
    )
    expect(surface.components.map((component) => component.name)).toEqual(['CustomerRepository', 'CachedCustomerRepository'])
  })

  it('keeps overloads that differ only in the type of their parameters', () => {
    const vocabulary: Vocabulary = {
      ...VOCABULARY,
      frameworkInterfaces: [
        {
          name: 'Paged',
          role: 'repository',
          typeParameters: ['T'],
          extends: [],
          operations: [
            { name: 'findAll', parameters: [{ name: 'sort', type: 'Sort' }], returns: 'List<T>' },
            { name: 'findAll', parameters: [{ name: 'pageable', type: 'Pageable' }], returns: 'Page<T>' },
          ],
        },
      ],
    }
    const [orders] = buildSurface(files('interface Orders extends Paged<Order> {}'), vocabulary).components
    expect(orders.operations.map((operation) => operation.returnsText)).toEqual(['List<Order>', 'Page<Order>'])
  })

  it('marks as asynchronous the inherited operations that return a promise', () => {
    const vocabulary: Vocabulary = {
      ...VOCABULARY,
      frameworkInterfaces: [
        {
          name: 'AsyncStore',
          role: 'repository',
          typeParameters: ['T'],
          extends: [],
          operations: [{ name: 'findOneBy', parameters: [], returns: 'Promise<T | null>' }],
        },
      ],
    }
    const [users] = buildSurface(files('interface Users extends AsyncStore<User> {}'), vocabulary).components
    expect(users.operations[0]).toMatchObject({ returnsText: 'Promise<User | null>', async: true })
  })

  it('keeps the nullable marker of an inherited type once its parameter is bound', () => {
    const vocabulary: Vocabulary = {
      ...VOCABULARY,
      frameworkInterfaces: [
        {
          name: 'Finder',
          role: 'repository',
          typeParameters: ['T'],
          extends: [],
          operations: [{ name: 'find', parameters: [], returns: 'Task<T?>' }],
        },
      ],
    }
    const [products] = buildSurface(files('interface Products extends Finder<Product> {}'), vocabulary).components
    expect(products.operations[0].returnsText).toBe('Task<Product?>')
  })
})
