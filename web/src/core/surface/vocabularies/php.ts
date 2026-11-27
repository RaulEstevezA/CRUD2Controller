/**
 * What PHP says about components: the repositories of Doctrine ORM (3.x) and of its Symfony bundle, with
 * the operations a custom one inherits.
 *
 * Eloquent models are Active Record, not repositories, so Laravel repositories and services are found by
 * their name. PHP arrays carry no item type; the vocabulary writes `array<T>` as the docblocks of these
 * libraries do, so the analysis knows what a list holds.
 */
import type { InheritedOperation, Vocabulary } from '../build.ts'

const op = (name: string, returns: string, ...parameters: [string, string][]): InheritedOperation => ({
  name,
  returns,
  parameters: parameters.map(([parameterName, type]) => ({ name: parameterName, type })),
})

const DOCTRINE: InheritedOperation[] = [
  op('find', 'T?', ['id', 'mixed']),
  op('findAll', 'array<T>'),
  op('findBy', 'array<T>', ['criteria', 'array'], ['orderBy', 'array'], ['limit', 'int'], ['offset', 'int']),
  op('findOneBy', 'T?', ['criteria', 'array'], ['orderBy', 'array']),
  op('count', 'int', ['criteria', 'array']),
]

export const PHP_VOCABULARY: Vocabulary = {
  language: 'php',
  generics: '<>',
  roleAnnotations: {},
  frameworkInterfaces: [
    { name: 'EntityRepository', role: 'repository', typeParameters: ['T'], extends: [], operations: DOCTRINE },
    // Symfony's DoctrineBundle: the same operations, with the entity manager given by the container
    { name: 'ServiceEntityRepository', role: 'repository', typeParameters: ['T'], extends: ['EntityRepository'], operations: [] },
    { name: 'ObjectRepository', role: 'repository', typeParameters: ['T'], extends: [], operations: DOCTRINE },
  ],
}
