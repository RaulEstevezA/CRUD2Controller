/**
 * TypeScript modules in the generated code: relative paths between files, written with the extension the
 * CRUD's own imports use (`.js` under `NodeNext`), and the `import` lines of a file. A name used only in
 * types is imported with `import type`; one used as a value (`new`, a call) with a plain `import`.
 */
import type { TypeRef } from '../../code/declarations.ts'
import type { CrudSurface } from '../../surface/types.ts'

/** Names of the language and of its standard library: nothing to import. */
const GLOBALS = new Set([
  'string',
  'number',
  'boolean',
  'bigint',
  'symbol',
  'object',
  'unknown',
  'any',
  'never',
  'void',
  'undefined',
  'null',
  'Promise',
  'Array',
  'ReadonlyArray',
  'Record',
  'Partial',
  'Required',
  'Readonly',
  'Pick',
  'Omit',
  'Date',
  'Map',
  'Set',
  'Error',
  'Iterable',
  'AsyncIterable',
  '[]',
  '|',
  '&',
])

/** The extension the CRUD writes in its relative imports: `.js` under `NodeNext`, `.ts`, or none. */
export function importExtension(surface: CrudSurface): string {
  const relative = surface.imports.filter((item) => item.startsWith('.'))
  if (relative.some((item) => item.endsWith('.js'))) return '.js'
  if (relative.some((item) => item.endsWith('.ts'))) return '.ts'
  return ''
}

/** The path to import `to` from `from`, both relative to the project: `../services/product.js`. */
export function relativePath(from: string, to: string, extension: string): string {
  const source = from.split('/').slice(0, -1)
  const target = to.replace(/\.(ts|tsx|mts|cts)$/, '').split('/')
  let common = 0
  while (common < source.length && common < target.length - 1 && source[common] === target[common]) common++
  const up = source.length - common
  const path = [...(up === 0 ? ['.'] : Array(up).fill('..')), ...target.slice(common)].join('/')
  return `${path}${extension}`
}

/**
 * The file an imported name comes from, as a path of the project, or `package:<name>` for a package: a
 * relative module is resolved against the file that imports it.
 */
function importedFile(imported: CrudSurface['imported'][string] | undefined): string | undefined {
  if (!imported) return undefined
  if (!imported.module.startsWith('.')) return `package:${imported.module}`
  if (!imported.file) return undefined
  const parts = imported.file.split('/').slice(0, -1)
  for (const part of imported.module.replace(/\.(js|ts|mjs|cjs)$/, '').split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.') parts.push(part)
  }
  return `${parts.join('/')}.ts`
}

/** The imports of one generated file. */
export class TypeScriptImports {
  private readonly modules = new Map<string, { values: Set<string>; types: Set<string> }>()
  private readonly unknown = new Set<string>()
  private readonly file: string
  private readonly surface: CrudSurface
  private readonly extension: string
  /** Files of the names the generated code declares itself, and of the outside objects */
  private readonly extra: Record<string, string>

  constructor(file: string, surface: CrudSurface, extra: Record<string, string>) {
    this.file = file
    this.surface = surface
    this.extension = importExtension(surface)
    this.extra = extra
  }

  /** Imports every name of a type, as types. */
  type(type: TypeRef | null): void {
    if (!type) return
    this.add(type.name, 'types')
    for (const arg of type.args) this.type(arg)
  }

  /** Imports a name used only in types. */
  typeName(name: string): string {
    this.add(name, 'types')
    return name
  }

  /** Imports a name used as a value. */
  value(name: string): string {
    this.add(name, 'values')
    return name
  }

  /** Imports names from a package (`vitest`, `@nestjs/common`). */
  fromPackage(module: string, name: string, kind: 'values' | 'types' = 'values'): void {
    this.entry(module)[kind].add(name)
  }

  /** The import lines: packages first, then the project's files, and a `TODO` for what has no file. */
  lines(): string[] {
    const sorted = [...this.modules.entries()].sort(([a], [b]) => {
      const local = (path: string) => (path.startsWith('.') ? 1 : 0)
      return local(a) - local(b) || (a < b ? -1 : 1)
    })
    const result = sorted.map(([module, { values, types }]) => {
      const onlyTypes = [...types].filter((name) => !values.has(name))
      if (values.size === 0) return `import type { ${onlyTypes.sort().join(', ')} } from '${module}'`
      const names = [...[...values].sort(), ...onlyTypes.sort().map((name) => `type ${name}`)]
      return `import { ${names.join(', ')} } from '${module}'`
    })
    if (this.unknown.size > 0) result.push(`// TODO: import ${[...this.unknown].sort().join(', ')} from the files that declare them.`)
    return result
  }

  private entry(module: string) {
    if (!this.modules.has(module)) this.modules.set(module, { values: new Set(), types: new Set() })
    return this.modules.get(module)!
  }

  private add(name: string, kind: 'values' | 'types'): void {
    const outer = name.split('.')[0]
    if (GLOBALS.has(outer) || /^[A-Z]$/.test(outer) || /^['"`\d]/.test(outer) || outer === '') return
    const file = this.extra[outer] ?? this.surface.locations[outer]?.file ?? importedFile(this.surface.imported[outer])
    if (file === this.file) return
    if (!file) {
      this.unknown.add(outer)
      return
    }
    // A package name (`@prisma/client`) is imported as it is; a file of the project by its relative path
    const module = file.startsWith('package:') ? file.slice('package:'.length) : relativePath(this.file, file, this.extension)
    this.entry(module)[kind].add(outer)
  }
}
