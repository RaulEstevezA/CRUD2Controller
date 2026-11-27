/**
 * What TypeScript says about components: the repository classes of TypeORM (0.3) and MikroORM (6), with the
 * operations a custom repository inherits by extending them.
 *
 * NestJS marks services and repositories alike with `@Injectable()`, so that decorator gives no role: the
 * name does. Signatures follow each library's documentation, with `T` for the entity.
 */
import type { InheritedOperation, Vocabulary } from '../build.ts'

const op = (name: string, returns: string, ...parameters: [string, string][]): InheritedOperation => ({
  name,
  returns,
  parameters: parameters.map(([parameterName, type]) => ({ name: parameterName, type })),
})

export const TYPESCRIPT_VOCABULARY: Vocabulary = {
  language: 'typescript',
  generics: '<>',
  roleAnnotations: {},
  frameworkInterfaces: [
    {
      // TypeORM: `class UserRepository extends Repository<User>`
      name: 'Repository',
      role: 'repository',
      typeParameters: ['T'],
      extends: [],
      operations: [
        op('find', 'Promise<T[]>', ['options', 'FindManyOptions<T>']),
        op('findBy', 'Promise<T[]>', ['where', 'FindOptionsWhere<T>']),
        op('findOne', 'Promise<T | null>', ['options', 'FindOneOptions<T>']),
        op('findOneBy', 'Promise<T | null>', ['where', 'FindOptionsWhere<T>']),
        op('count', 'Promise<number>', ['options', 'FindManyOptions<T>']),
        op('exists', 'Promise<boolean>', ['options', 'FindManyOptions<T>']),
        op('create', 'T', ['entityLike', 'DeepPartial<T>']),
        op('save', 'Promise<T>', ['entity', 'T']),
        op('insert', 'Promise<InsertResult>', ['entity', 'DeepPartial<T>']),
        op('update', 'Promise<UpdateResult>', ['criteria', 'FindOptionsWhere<T>'], ['partialEntity', 'DeepPartial<T>']),
        op('remove', 'Promise<T>', ['entity', 'T']),
        op('delete', 'Promise<DeleteResult>', ['criteria', 'FindOptionsWhere<T>']),
      ],
    },
    {
      // MikroORM: `class UserRepository extends EntityRepository<User>`; writes go through the EntityManager
      name: 'EntityRepository',
      role: 'repository',
      typeParameters: ['T'],
      extends: [],
      operations: [
        op('find', 'Promise<T[]>', ['where', 'FilterQuery<T>']),
        op('findAll', 'Promise<T[]>'),
        op('findOne', 'Promise<T | null>', ['where', 'FilterQuery<T>']),
        op('findOneOrFail', 'Promise<T>', ['where', 'FilterQuery<T>']),
        op('count', 'Promise<number>', ['where', 'FilterQuery<T>']),
        op('create', 'T', ['data', 'RequiredEntityData<T>']),
      ],
    },
  ],
}
