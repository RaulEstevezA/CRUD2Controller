/**
 * What Java says about components: the stereotypes of Spring and Jakarta, and the repository interfaces of
 * Spring Data (3.x) and Quarkus Panache with the operations they give without declaring them.
 *
 * Signatures follow each library's documentation, with `T` for the entity and `ID` for its key. Spring
 * Data's own `S extends T` parameters are written as `T`: a caller passes and gets back the entity.
 */
import type { FrameworkInterface, InheritedOperation, Vocabulary } from '../build.ts'

const op = (name: string, returns: string, ...parameters: [string, string][]): InheritedOperation => ({
  name,
  returns,
  parameters: parameters.map(([parameterName, type]) => ({ name: parameterName, type })),
})

const repository = (name: string, typeParameters: string[], parents: string[], operations: InheritedOperation[]): FrameworkInterface => ({
  name,
  role: 'repository',
  typeParameters,
  extends: parents,
  operations,
})

const CRUD: InheritedOperation[] = [
  op('save', 'T', ['entity', 'T']),
  op('saveAll', 'Iterable<T>', ['entities', 'Iterable<T>']),
  op('findById', 'Optional<T>', ['id', 'ID']),
  op('existsById', 'boolean', ['id', 'ID']),
  op('findAll', 'Iterable<T>'),
  op('findAllById', 'Iterable<T>', ['ids', 'Iterable<ID>']),
  op('count', 'long'),
  op('deleteById', 'void', ['id', 'ID']),
  op('delete', 'void', ['entity', 'T']),
  op('deleteAllById', 'void', ['ids', 'Iterable<ID>']),
  op('deleteAll', 'void', ['entities', 'Iterable<T>']),
  op('deleteAll', 'void'),
]

const PANACHE: InheritedOperation[] = [
  op('findById', 'T', ['id', 'ID']),
  op('findByIdOptional', 'Optional<T>', ['id', 'ID']),
  op('listAll', 'List<T>'),
  op('persist', 'void', ['entity', 'T']),
  op('deleteById', 'boolean', ['id', 'ID']),
  op('delete', 'void', ['entity', 'T']),
  op('count', 'long'),
]

export const JAVA_VOCABULARY: Vocabulary = {
  language: 'java',
  generics: '<>',
  roleAnnotations: {
    // Spring stereotypes; Micronaut Data and Jakarta Data mark their repositories with @Repository too
    Service: 'service',
    Repository: 'repository',
  },
  frameworkInterfaces: [
    // Spring Data Commons: the marker, then each layer of operations
    repository('Repository', ['T', 'ID'], [], []),
    repository('CrudRepository', ['T', 'ID'], [], CRUD),
    repository(
      'ListCrudRepository',
      ['T', 'ID'],
      ['CrudRepository'],
      [
        op('saveAll', 'List<T>', ['entities', 'Iterable<T>']),
        op('findAll', 'List<T>'),
        op('findAllById', 'List<T>', ['ids', 'Iterable<ID>']),
      ],
    ),
    repository(
      'PagingAndSortingRepository',
      ['T', 'ID'],
      [],
      [op('findAll', 'Iterable<T>', ['sort', 'Sort']), op('findAll', 'Page<T>', ['pageable', 'Pageable'])],
    ),
    repository('ListPagingAndSortingRepository', ['T', 'ID'], ['PagingAndSortingRepository'], [op('findAll', 'List<T>', ['sort', 'Sort'])]),
    // Spring Data JPA and MongoDB
    repository(
      'JpaRepository',
      ['T', 'ID'],
      ['ListCrudRepository', 'ListPagingAndSortingRepository'],
      [
        op('flush', 'void'),
        op('saveAndFlush', 'T', ['entity', 'T']),
        op('getReferenceById', 'T', ['id', 'ID']),
        op('deleteAllInBatch', 'void', ['entities', 'Iterable<T>']),
        op('deleteAllInBatch', 'void'),
      ],
    ),
    repository(
      'MongoRepository',
      ['T', 'ID'],
      ['ListCrudRepository', 'ListPagingAndSortingRepository'],
      [op('insert', 'T', ['entity', 'T']), op('insert', 'List<T>', ['entities', 'Iterable<T>'])],
    ),
    // Quarkus Panache: PanacheRepository keys its entities by a Long
    repository('PanacheRepositoryBase', ['T', 'ID'], [], PANACHE),
    repository(
      'PanacheRepository',
      ['T'],
      [],
      PANACHE.map((operation) => ({
        ...operation,
        parameters: operation.parameters.map((parameter) => ({ ...parameter, type: parameter.type.replace('ID', 'Long') })),
      })),
    ),
  ],
}
