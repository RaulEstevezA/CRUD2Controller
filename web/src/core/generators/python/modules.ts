/**
 * Python modules in the generated code: where each file goes, and the `import` lines its annotations need.
 * A name is imported from the module of the file that declares it; the usual names of the standard library
 * from their module; a name whose module the input does not say is left to the user with a `TODO`.
 */
import type { TypeRef } from '../../code/declarations.ts'
import type { CrudSurface } from '../../surface/types.ts'

/** Names that need no import. */
const BUILTINS = new Set([
  'int',
  'str',
  'float',
  'bool',
  'bytes',
  'list',
  'dict',
  'set',
  'frozenset',
  'tuple',
  'object',
  'None',
  'type',
  '|',
])

/** Where the standard library keeps the names a CRUD's annotations use. */
const STANDARD: Record<string, string> = {
  Any: 'typing',
  Optional: 'typing',
  Union: 'typing',
  Literal: 'typing',
  Self: 'typing',
  Mapping: 'collections.abc',
  Sequence: 'collections.abc',
  Iterable: 'collections.abc',
  Iterator: 'collections.abc',
  Awaitable: 'collections.abc',
  Coroutine: 'collections.abc',
  AsyncIterator: 'collections.abc',
  datetime: 'datetime',
  date: 'datetime',
  time: 'datetime',
  timedelta: 'datetime',
  Decimal: 'decimal',
  UUID: 'uuid',
}

/** The module of a file: `app/services/product.py` gives `app.services.product`. */
export function moduleOfFile(path: string): string {
  const parts = path
    .replace(/\\/g, '/')
    .replace(/\.pyi?$/, '')
    .split('/')
    .filter((part) => part !== '' && part !== '.')
  // A `src` layout keeps its packages under `src/`
  if (parts[0] === 'src' && parts.length > 1) parts.shift()
  if (parts.at(-1) === '__init__') parts.pop()
  return parts.join('.')
}

/** The imports of one generated module, grouped as the usual Python style orders them. */
export class PythonImports {
  private readonly modules = new Map<string, Set<string>>()
  private readonly plain = new Set<string>()
  private readonly unknown = new Set<string>()
  private readonly surface: CrudSurface
  private readonly own: string
  /** Modules of the names the generated code declares itself, and of the outside objects */
  private readonly extra: Record<string, string>

  constructor(own: string, surface: CrudSurface, extra: Record<string, string>) {
    this.own = own
    this.surface = surface
    this.extra = extra
  }

  /**
   * Imports every name of an annotation.
   *
   * @param scope The module the annotation was written in: a name found nowhere else is in its namespace,
   *   declared or imported there, and is imported from it.
   */
  type(type: TypeRef | null, scope?: string): void {
    if (!type) return
    this.name(type.name, scope)
    for (const arg of type.args) this.type(arg, scope)
  }

  /** Imports a name, resolving its module. */
  name(name: string, scope?: string): string {
    const bare = name.replace(/^["']|["']$/g, '')
    if (BUILTINS.has(bare) || bare.includes('.') || /^[A-Z]$/.test(bare) || /^["']/.test(name) || bare === '') return bare
    const imported = this.surface.imported[bare]?.module
    const module =
      this.extra[bare] ?? this.located(bare) ?? (imported && !imported.startsWith('.') ? imported : undefined) ?? STANDARD[bare] ?? scope
    if (module === undefined) this.unknown.add(bare)
    else if (module !== this.own) this.from(module, bare)
    return bare
  }

  /** `from module import name`. */
  from(module: string, name: string): void {
    if (!this.modules.has(module)) this.modules.set(module, new Set())
    this.modules.get(module)!.add(name)
  }

  /** `import module`. */
  module(module: string): void {
    this.plain.add(module)
  }

  /** The import lines: the standard library, the libraries, the project's own modules, and a `TODO` for the rest. */
  lines(): string[] {
    const standard = new Set(['typing', 'collections.abc', 'datetime', 'decimal', 'uuid', 'dataclasses', 'unittest.mock', 'asyncio'])
    const entries = [...this.modules.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
    const line = ([module, names]: [string, Set<string>]) => `from ${module} import ${[...names].sort().join(', ')}`
    const groups = [
      [
        ...[...this.plain].filter((module) => standard.has(module)).map((module) => `import ${module}`),
        ...entries.filter(([module]) => standard.has(module)).map(line),
      ],
      [...[...this.plain].filter((module) => !standard.has(module)).map((module) => `import ${module}`)],
      entries.filter(([module]) => !standard.has(module)).map(line),
      this.unknown.size > 0 ? [`# TODO: import ${[...this.unknown].sort().join(', ')} from the modules that declare them.`] : [],
    ].filter((group) => group.length > 0)
    return groups.flatMap((group, index) => (index < groups.length - 1 ? [...group, ''] : group))
  }

  /** The module a type of the CRUD is declared in, when its file says. */
  moduleOf(name: string): string | undefined {
    return this.located(name)
  }

  private located(name: string): string | undefined {
    const location = this.surface.locations[name]
    if (!location) return undefined
    if (location.file) return moduleOfFile(location.file)
    return location.module === '' ? undefined : location.module
  }
}
