/**
 * Tests of the C# vocabulary: Ardalis repositories inherit their operations; interfaces go by name and
 * their implementations are left out.
 */
import { describe, expect, it } from 'vitest'
import { csharpReader } from '../../importers/code/csharp.ts'
import { buildSurface } from '../build.ts'
import { CSHARP_VOCABULARY } from './csharp.ts'

function surface(text: string) {
  const result = csharpReader.read(text)
  if (!result.ok) throw new Error(result.error.code)
  return buildSurface([result.file], CSHARP_VOCABULARY)
}

describe('CSHARP_VOCABULARY', () => {
  it('gives a repository of the template the operations of IRepositoryBase and IReadRepositoryBase, awaited', () => {
    const [products] = surface(
      'public interface IProductRepository : IRepository<Product> { Task<Product?> FindBySkuAsync(string sku); }',
    ).components
    expect(products.operations.map((operation) => [operation.name, operation.returnsText, operation.async])).toEqual([
      ['FindBySkuAsync', 'Task<Product?>', true],
      ['AddAsync', 'Task<Product>', true],
      ['UpdateAsync', 'Task<int>', true],
      ['DeleteAsync', 'Task<int>', true],
      ['SaveChangesAsync', 'Task<int>', true],
      ['GetByIdAsync', 'Task<Product?>', true],
      ['ListAsync', 'Task<List<Product>>', true],
      ['CountAsync', 'Task<int>', true],
      ['AnyAsync', 'Task<bool>', true],
    ])
  })

  it('keeps a service interface and leaves out the class that implements it', () => {
    const { components } = surface(`
public interface IProductService { Task<ProductRead> GetAsync(int id); }
public class ProductService(IProductRepository products) : IProductService { public Task<ProductRead> GetAsync(int id) => null!; }`)
    expect(components.map((component) => [component.name, component.role])).toEqual([['IProductService', 'service']])
  })
})
