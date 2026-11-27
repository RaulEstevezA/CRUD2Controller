/**
 * C# types in the generated code: how a type read from the CRUD is written, and the `using` directives a
 * file needs. A type is found in the namespace the CRUD declares it in; the names of `System` and its
 * collections come with the implicit usings of an SDK project; anything else comes with the usings the
 * CRUD's own files have.
 */
import type { CodeFile, TypeRef } from '../../code/declarations.ts'
import type { CrudSurface } from '../../surface/types.ts'

/** Names that the implicit usings of an SDK project, or the language itself, already give. */
const IMPLICIT = new Set([
  'string',
  'int',
  'long',
  'short',
  'byte',
  'bool',
  'decimal',
  'double',
  'float',
  'char',
  'object',
  'void',
  'Guid',
  'DateTime',
  'DateTimeOffset',
  'DateOnly',
  'TimeOnly',
  'TimeSpan',
  'Task',
  'ValueTask',
  'List',
  'IList',
  'IReadOnlyList',
  'IEnumerable',
  'ICollection',
  'IReadOnlyCollection',
  'Dictionary',
  'IDictionary',
  'IReadOnlyDictionary',
  'HashSet',
  'ISet',
  'CancellationToken',
  'Func',
  'Action',
  'Exception',
  'IAsyncEnumerable',
  'Nullable',
  'Array',
])

/** Value types, which have no `null` to stand for a missing value. */
export const VALUE_TYPES = new Set([
  'int',
  'long',
  'short',
  'byte',
  'bool',
  'decimal',
  'double',
  'float',
  'char',
  'Guid',
  'DateTime',
  'DateTimeOffset',
  'DateOnly',
  'TimeOnly',
  'TimeSpan',
])

/** Writes a type read from the CRUD as C# writes it. */
export function csharpType(type: TypeRef): string {
  const nullable = type.nullable ? '?' : ''
  if (type.name === '[]') return `${csharpType(type.args[0])}[]${nullable}`
  return `${type.args.length > 0 ? `${type.name}<${type.args.map(csharpType).join(', ')}>` : type.name}${nullable}`
}

/** The `using` directives of one generated file, sorted as the usual style does (`System` first). */
export class CSharpUsings {
  private readonly namespaces = new Set<string>()
  private readonly own: string
  private readonly surface: CrudSurface
  private readonly objects: CodeFile | null

  constructor(own: string, surface: CrudSurface, objects: CodeFile | null) {
    this.own = own
    this.surface = surface
    this.objects = objects
  }

  /** Adds what every name of a type needs; returns how the file writes it. */
  type(type: TypeRef): string {
    this.use(type)
    return csharpType(type)
  }

  /** Adds what a name needs. */
  name(name: string): string {
    this.add(name)
    return name
  }

  /** Adds a namespace as it is (`NSubstitute`, `Xunit`). */
  namespace(name: string): void {
    this.namespaces.add(name)
  }

  lines(): string[] {
    const list = [...this.namespaces].filter((name) => name !== '' && name !== this.own && !this.own.startsWith(`${name}.`))
    return list
      .sort((a, b) => (a.startsWith('System') === b.startsWith('System') ? (a < b ? -1 : 1) : a.startsWith('System') ? -1 : 1))
      .map((name) => `using ${name};`)
  }

  private use(type: TypeRef): void {
    if (type.name !== '[]') this.add(type.name)
    for (const arg of type.args) this.use(arg)
  }

  private add(name: string): void {
    const outer = name.split('.')[0]
    if (IMPLICIT.has(outer) || (/^T[A-Z]?\w*$/.test(outer) && outer.length <= 2)) return
    const location =
      this.surface.locations[outer] ?? (this.objects?.types.some((type) => type.name === outer) ? { module: this.objects.module } : null)
    if (location) {
      this.namespaces.add(location.module)
      return
    }
    // A type from outside the CRUD: the namespaces its files use may hold it
    for (const using of [...this.surface.imports, ...(this.objects?.imports ?? [])])
      if (!using.startsWith('System')) this.namespaces.add(using)
  }
}
