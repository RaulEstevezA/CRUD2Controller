/**
 * PHP names in the generated code: the `use` statements a file needs. A class is found in the namespace the
 * CRUD declares it in, or as the CRUD's own files import it; the language's types and global classes need
 * nothing.
 */
import type { CodeFile, TypeRef } from '../../code/declarations.ts'
import type { CrudSurface } from '../../surface/types.ts'

/** Types of the language, which need no `use`. */
const BUILTIN = new Set([
  'int',
  'string',
  'float',
  'bool',
  'array',
  'iterable',
  'callable',
  'object',
  'mixed',
  'void',
  'null',
  'never',
  'self',
  'static',
  'true',
  'false',
  'list',
  '|',
  '&',
  '[]',
])

const simple = (name: string) => name.split('\\').pop()!

/** The `use` statements of one generated file, sorted. */
export class PhpUses {
  private readonly names = new Set<string>()
  private readonly own: string
  private readonly surface: CrudSurface
  private readonly objects: CodeFile | null

  constructor(own: string, surface: CrudSurface, objects: CodeFile | null) {
    this.own = own
    this.surface = surface
    this.objects = objects
  }

  /** Adds every class of a type. */
  type(type: TypeRef | null): void {
    if (!type) return
    this.name(type.name)
    for (const arg of type.args) this.type(arg)
  }

  /** Adds a class by its name; a qualified name (`\\DateTimeImmutable`) is written as it is. */
  name(name: string): string {
    if (BUILTIN.has(name.toLowerCase()) || name.includes('\\')) return name
    const location =
      this.surface.locations[name] ?? (this.objects?.types.some((type) => type.name === name) ? { module: this.objects.module } : null)
    if (location) {
      if (location.module !== '' && location.module !== this.own) this.names.add(`${location.module}\\${name}`)
      return name
    }
    const imported = [...this.surface.imports, ...(this.objects?.imports ?? [])].find((item) => simple(item) === name)
    if (imported) this.names.add(imported.replace(/^\\/, ''))
    return name
  }

  /** Adds a qualified name as it is (`PHPUnit\\Framework\\TestCase`). */
  qualified(name: string): string {
    this.names.add(name)
    return simple(name)
  }

  lines(): string[] {
    return [...this.names].sort().map((name) => `use ${name};`)
  }
}
