/**
 * Java types in the generated code: how a type read from the CRUD is written, and where it is imported from.
 * A type is imported from where the CRUD declares it, else as the CRUD's own files import it, else from the
 * JDK; nothing is imported for `java.lang`, the controller's own package or the default package.
 */
import type { CodeFile, TypeRef } from '../../code/declarations.ts'
import type { CrudSurface } from '../../surface/types.ts'

const simple = (name: string) => name.split('.').pop()!

/** Names that need no import. */
const JAVA_LANG = new Set([
  'String',
  'Object',
  'Long',
  'Integer',
  'Short',
  'Byte',
  'Double',
  'Float',
  'Boolean',
  'Character',
  'Number',
  'Void',
  'Iterable',
  'RuntimeException',
  'Exception',
  'Comparable',
  'Record',
  'Enum',
])

const PRIMITIVES = new Set(['long', 'int', 'short', 'byte', 'double', 'float', 'boolean', 'char', 'void'])

/** Where the JDK keeps the types a CRUD usually uses. */
const JDK: Record<string, string> = {
  List: 'java.util',
  Set: 'java.util',
  Map: 'java.util',
  Collection: 'java.util',
  Optional: 'java.util',
  UUID: 'java.util',
  Arrays: 'java.util',
  BigDecimal: 'java.math',
  BigInteger: 'java.math',
  LocalDate: 'java.time',
  LocalDateTime: 'java.time',
  LocalTime: 'java.time',
  OffsetDateTime: 'java.time',
  ZonedDateTime: 'java.time',
  Instant: 'java.time',
  Duration: 'java.time',
  Stream: 'java.util.stream',
  StreamSupport: 'java.util.stream',
  CompletableFuture: 'java.util.concurrent',
}

/** Spring Data's types, when the CRUD uses Spring Data. */
const SPRING_DATA: Record<string, string> = {
  Page: 'org.springframework.data.domain',
  Slice: 'org.springframework.data.domain',
  PageImpl: 'org.springframework.data.domain',
  SliceImpl: 'org.springframework.data.domain',
  Pageable: 'org.springframework.data.domain',
  PageRequest: 'org.springframework.data.domain',
  Sort: 'org.springframework.data.domain',
}

/** Writes a type read from the CRUD as Java writes it. */
export function javaType(type: TypeRef): string {
  if (type.name === '[]') return `${javaType(type.args[0])}[]`
  return type.args.length > 0 ? `${type.name}<${type.args.map(javaType).join(', ')}>` : type.name
}

/** Whether a type is a primitive, which has no `null` and no class to mock. */
export const isPrimitive = (type: TypeRef) => PRIMITIVES.has(type.name)

/** The imports of one generated file, resolved against the CRUD and kept sorted. */
export class JavaImports {
  private readonly names = new Set<string>()
  private readonly statics = new Set<string>()

  /**
   * @param packageName The package of the file being written.
   * @param surface The CRUD, with where each type is declared and what its files import.
   * @param objects The file of the outside objects, when there is one.
   */
  private readonly packageName: string
  private readonly surface: CrudSurface
  private readonly objects: CodeFile | null

  constructor(packageName: string, surface: CrudSurface, objects: CodeFile | null) {
    this.packageName = packageName
    this.surface = surface
    this.objects = objects
  }

  /** Imports a type and every type in its arguments; returns how the file writes it. */
  type(type: TypeRef): string {
    this.use(type)
    return javaType(type)
  }

  /** Imports a name by its simple name, resolving where it comes from. */
  name(name: string): string {
    this.add(name)
    return name
  }

  /** Imports a qualified name as it is (`org.junit.jupiter.api.Test`). */
  qualified(name: string): string {
    this.names.add(name)
    return simple(name)
  }

  /** A static import (`org.mockito.Mockito.*`). */
  staticImport(name: string): void {
    this.statics.add(name)
  }

  /** The import lines, static ones first, as the usual Java style orders them. */
  lines(): string[] {
    const sorted = [...this.names].filter((name) => name.slice(0, name.lastIndexOf('.')) !== this.packageName).sort()
    return [...[...this.statics].sort().map((name) => `import static ${name};`), ...sorted.map((name) => `import ${name};`)]
  }

  private use(type: TypeRef): void {
    if (type.name !== '[]') this.add(type.name)
    for (const arg of type.args) this.use(arg)
  }

  private add(name: string): void {
    // A nested type of the CRUD (`Order.Line`) is imported through its outer type; a qualified name needs nothing
    const outer = name.split('.')[0]
    if (name.includes('.')) {
      if (this.surface.locations[outer]) this.add(outer)
      return
    }
    if (JAVA_LANG.has(name) || PRIMITIVES.has(name) || name === '?' || /^[A-Z]$/.test(name)) return
    const location =
      this.surface.locations[name] ?? (this.objects?.types.some((type) => type.name === name) ? { module: this.objects.module } : null)
    if (location) {
      if (location.module !== '' && location.module !== this.packageName) this.names.add(`${location.module}.${name}`)
      return
    }
    const imports = [...this.surface.imports, ...(this.objects?.imports ?? [])]
    const explicit = imports.find((item) => simple(item) === name)
    if (explicit) {
      this.names.add(explicit)
      return
    }
    if (JDK[name]) this.names.add(`${JDK[name]}.${name}`)
    else if (SPRING_DATA[name] && imports.some((item) => item.startsWith('org.springframework.data')))
      this.names.add(`${SPRING_DATA[name]}.${name}`)
    // Not declared nor imported by name: it may come through a wildcard import of the CRUD (`app.entities.*`)
    else for (const item of imports) if (item.endsWith('.*')) this.names.add(item)
  }
}
