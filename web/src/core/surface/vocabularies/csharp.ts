/**
 * What C# says about components: the repository interfaces of Ardalis.Specification (8.x), the usual base of
 * repositories in .NET clean architecture templates, with the operations they give.
 *
 * EF Core has no repository base type (`DbSet<T>` is a property of the context), so hand-written
 * `IProductRepository` and `IProductService` interfaces are found by their name. Every operation takes an
 * optional `CancellationToken`, left out here as callers rarely pass it.
 */
import type { InheritedOperation, Vocabulary } from '../build.ts'

const op = (name: string, returns: string, ...parameters: [string, string][]): InheritedOperation => ({
  name,
  returns,
  parameters: parameters.map(([parameterName, type]) => ({ name: parameterName, type })),
})

const READ: InheritedOperation[] = [
  // GetByIdAsync<TId>: the key type is generic in the method, so it is written as `object`
  op('GetByIdAsync', 'Task<T?>', ['id', 'object']),
  op('ListAsync', 'Task<List<T>>'),
  op('CountAsync', 'Task<int>'),
  op('AnyAsync', 'Task<bool>'),
]

export const CSHARP_VOCABULARY: Vocabulary = {
  language: 'csharp',
  generics: '<>',
  roleAnnotations: {},
  frameworkInterfaces: [
    { name: 'IReadRepositoryBase', role: 'repository', typeParameters: ['T'], extends: [], operations: READ },
    {
      name: 'IRepositoryBase',
      role: 'repository',
      typeParameters: ['T'],
      extends: ['IReadRepositoryBase'],
      operations: [
        op('AddAsync', 'Task<T>', ['entity', 'T']),
        op('UpdateAsync', 'Task<int>', ['entity', 'T']),
        op('DeleteAsync', 'Task<int>', ['entity', 'T']),
        op('SaveChangesAsync', 'Task<int>'),
      ],
    },
    // Ardalis' marker interfaces of the template: IRepository<T> and IReadRepository<T>
    { name: 'IRepository', role: 'repository', typeParameters: ['T'], extends: ['IRepositoryBase'], operations: [] },
    { name: 'IReadRepository', role: 'repository', typeParameters: ['T'], extends: ['IReadRepositoryBase'], operations: [] },
  ],
}
