/**
 * The conversions the user's project already has, written by Mapper (decision 7): a function that takes one
 * object and gives another, `toProduct(CreateProductRequest): Product`. A controller calls them instead of
 * building the object field by field, so a field Mapper transforms gets its value with no `TODO`.
 *
 * Read as Mapper writes them in each language, and as anyone would write them by hand:
 * - a function of the module (TypeScript, Python): `mapUserDtoToUser(source)`;
 * - a static method (Java, C# and its extension methods, PHP): `UserDtoMapper.toUser(source)`;
 * - a method of a MapStruct interface (`@Mapper`), called through its generated implementation.
 */
import type { CodeFile, MethodDecl, TypeRef } from '../code/declarations.ts'

export type ConversionCall =
  /** A function of a module */
  | { kind: 'function'; name: string }
  /** A static method of a class */
  | { kind: 'static'; owner: string; name: string }
  /** A method of a MapStruct mapper, an interface whose implementation MapStruct writes */
  | { kind: 'mapstruct'; owner: string; name: string }

export interface Conversion {
  /** The type it takes (`CreateProductRequest`) */
  from: string
  /** The type it gives (`Product`) */
  to: string
  call: ConversionCall
}

const simple = (name: string) => name.split(/[.\\]/).pop()!

/** Types that are not objects to convert: a function that takes or gives one is something else. */
const VALUES = new Set([
  'string',
  'String',
  'str',
  'int',
  'long',
  'Long',
  'Integer',
  'number',
  'bool',
  'boolean',
  'Boolean',
  'float',
  'double',
  'void',
  'None',
  'array',
  'list',
  'dict',
  'object',
  'Object',
  'mixed',
  'any',
  'unknown',
])

/** The object type of a parameter or result, when it is one: `UserDto`, not `string` nor `List<User>`. */
function objectType(type: TypeRef | null): string | null {
  if (!type || type.args.length > 0 || type.name === '|' || type.name === '[]') return null
  const name = simple(type.name.replace(/^\?/, ''))
  return VALUES.has(name) ? null : name
}

/** A conversion when a function has the shape of one: one object in, another object out. */
function asConversion(method: MethodDecl, call: ConversionCall): Conversion | null {
  if (method.private || method.constructor || method.parameters.length !== 1) return null
  const from = objectType(method.parameters[0].type)
  const to = objectType(method.returns)
  return from && to && from !== to ? { from, to, call } : null
}

/**
 * Finds the conversions a file declares.
 *
 * @param file The code read from what the user gave as Mapper's code, in the language of the CRUD.
 */
export function readConversions(file: CodeFile): Conversion[] {
  const found: Conversion[] = []
  for (const fn of file.functions ?? []) {
    const conversion = asConversion(fn, { kind: 'function', name: fn.name })
    if (conversion) found.push(conversion)
  }
  for (const type of file.types) {
    const mapstruct = type.kind === 'interface' && type.annotations.some((annotation) => simple(annotation.name) === 'Mapper')
    for (const method of type.methods) {
      if (!mapstruct && !method.static) continue
      const call: ConversionCall = mapstruct
        ? { kind: 'mapstruct', owner: type.name, name: method.name }
        : { kind: 'static', owner: type.name, name: method.name }
      const conversion = asConversion(method, call)
      if (conversion) found.push(conversion)
    }
  }
  return found
}

/** The conversion from one type to another, when exactly one says so; two are the user's to choose. */
export function conversionBetween(conversions: Conversion[], from: string, to: string): Conversion | null {
  const matching = conversions.filter((conversion) => conversion.from === from && conversion.to === to)
  return matching.length === 1 ? matching[0] : null
}
