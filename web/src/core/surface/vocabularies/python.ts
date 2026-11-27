/**
 * What Python says about components: the managers and query sets of Django (5.x), the closest it has to
 * framework repositories, with the operations a custom one inherits.
 *
 * SQLAlchemy, SQLModel and Pydantic have no repository base class, so their repositories are found by their
 * name (`ProductRepository`) or by being protocols and abstract classes. A custom manager is usually written
 * without generic arguments (`class ProductManager(models.Manager)`), so `T` stays unbound until the
 * analysis finds the model it serves.
 */
import type { InheritedOperation, Vocabulary } from '../build.ts'

const op = (name: string, returns: string, ...parameters: [string, string][]): InheritedOperation => ({
  name,
  returns,
  parameters: parameters.map(([parameterName, type]) => ({ name: parameterName, type })),
})

/** Lookups are keyword arguments (`get(sku="A-1")`): one variadic `filters` parameter stands for them. */
const QUERIES: InheritedOperation[] = [
  op('all', 'QuerySet<T>'),
  op('filter', 'QuerySet<T>', ['filters', 'Any']),
  op('exclude', 'QuerySet<T>', ['filters', 'Any']),
  op('get', 'T', ['filters', 'Any']),
  op('first', 'T | None'),
  op('count', 'int'),
  op('exists', 'bool'),
  op('create', 'T', ['values', 'Any']),
  op('get_or_create', 'tuple<T, bool>', ['defaults', 'Any']),
  op('update_or_create', 'tuple<T, bool>', ['defaults', 'Any']),
  op('update', 'int', ['values', 'Any']),
  op('delete', 'tuple<int, dict<str, int>>'),
  // Asynchronous versions (Django 4.1+)
  op('aget', 'Awaitable<T>', ['filters', 'Any']),
  op('acreate', 'Awaitable<T>', ['values', 'Any']),
  op('acount', 'Awaitable<int>'),
]

export const PYTHON_VOCABULARY: Vocabulary = {
  language: 'python',
  generics: '[]',
  roleAnnotations: {},
  frameworkInterfaces: [
    { name: 'Manager', role: 'repository', typeParameters: ['T'], extends: [], operations: QUERIES },
    { name: 'QuerySet', role: 'repository', typeParameters: ['T'], extends: [], operations: QUERIES },
  ],
}
