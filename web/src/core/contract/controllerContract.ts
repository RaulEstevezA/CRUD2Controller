/**
 * The `controller-contract.json` written at the root of every generated project (docs/interoperability.md):
 * the controllers exactly as they were written, so Controller2API can put endpoints on them without reading
 * the code back. It has nothing of HTTP: routes, verbs and status codes are Controller2API's to decide.
 *
 * It is built from the plan, the same for every language; each generator only says how it named things.
 */
import type { DomainError, DomainErrorKind } from '../analysis/operations.ts'
import { words } from '../analysis/words.ts'
import type { FieldDecl, ParameterDecl, TypeDecl, TypeRef } from '../code/declarations.ts'
import type { GeneratedFile } from '../export/files.ts'
import type { ControllerPlan, MethodPlan, ProjectPlan } from '../generators/plan.ts'
import type { ContainerId } from '../generators/settings.ts'
import type { CrudSurface } from '../surface/types.ts'

/** The role of a parameter, so Controller2API knows where it comes from: the path, the body, the query. */
export type ParameterRole = 'key' | 'body' | 'filter' | 'paging' | 'other'

/** How a generator named what it wrote, in its language. */
export interface ContractNaming {
  controller: (controller: ControllerPlan) => { name: string; module: string }
  method: (method: MethodPlan) => string
  /** The generated `notFound` error, or the CRUD's own */
  notFound: { name: string; module: string }
  /** Where the generated response DTOs live */
  responsesModule: string
}

const simple = (name: string) => name.split(/[.\\]/).pop()!

/** Parameter names and types that page a list. */
const PAGING_NAMES = new Set([
  'offset',
  'limit',
  'page',
  'size',
  'per page',
  'page size',
  'cursor',
  'after',
  'before',
  'skip',
  'take',
  'first',
])
const PAGING_TYPES = new Set(['Pageable', 'PageRequest', 'Sort', 'CursorRequest'])

/**
 * The role of each parameter of a method, by the kind of the method and the types of the CRUD. Every part of a
 * composite key (`orderId, line`) is a key.
 */
function roles(method: MethodPlan, classes: Set<string>, keyFields: string[]): ParameterRole[] {
  const said = (name: string) => words(name).join(' ')
  return method.call.parameters.map((parameter: ParameterDecl, index) => {
    if (method.input && index === method.input.parameter) return 'body'
    const type = parameter.type ? simple(parameter.type.name) : ''
    if (PAGING_TYPES.has(type) || PAGING_NAMES.has(words(parameter.name).join(' '))) return 'paging'
    if (classes.has(type) || /^(Partial|Mapping|Record|dict|Map)$/.test(type)) return 'body'
    const keyed = ['get', 'update', 'delete', 'link', 'unlink']
    if (keyed.includes(method.kind) && (index === 0 || ((method.kind === 'link' || method.kind === 'unlink') && index === 1))) return 'key'
    if (['get', 'update', 'delete'].includes(method.kind) && keyFields.some((field) => said(field) === said(parameter.name))) return 'key'
    if (method.kind === 'find' || method.kind === 'listByParent' || method.by.length > 0) return 'filter'
    return 'other'
  })
}

/** The type a method returns, by name: its response, or the CRUD's type. */
function returned(method: MethodPlan): string | null {
  if (method.output.kind === 'object') return method.output.object.name
  return method.result.item ? simple(method.result.item.name) : null
}

/** How a list is paged, if any list method says: by its parameters' roles and names. */
function paging(plan: ProjectPlan): 'offset' | 'cursor' | 'page' | 'none' {
  const names = plan.controllers.flatMap((controller) =>
    controller.methods.flatMap((method) => method.call.parameters.map((parameter) => words(parameter.name).join(' '))),
  )
  if (names.some((name) => ['cursor', 'after', 'before'].includes(name))) return 'cursor'
  if (names.some((name) => ['offset', 'skip'].includes(name))) return 'offset'
  if (names.some((name) => ['page', 'page size', 'size', 'per page'].includes(name))) return 'page'
  return 'none'
}

/** What a field holds, the same in every language, so Controller2API can describe it in OpenAPI. */
export type FieldKind = 'string' | 'integer' | 'number' | 'decimal' | 'boolean' | 'date' | 'datetime' | 'uuid' | 'array' | 'object'

const KIND_OF_NAME: Record<string, FieldKind> = Object.fromEntries(
  (
    [
      ['string', ['string', 'str', 'String', 'char', 'Character', 'CharSequence', 'text']],
      [
        'integer',
        [
          'int',
          'Integer',
          'long',
          'Long',
          'short',
          'Short',
          'byte',
          'Byte',
          'BigInteger',
          'Int32',
          'Int64',
          'Int16',
          'uint',
          'ulong',
          'bigint',
        ],
      ],
      ['number', ['float', 'Float', 'double', 'Double', 'number', 'Single']],
      ['decimal', ['BigDecimal', 'decimal', 'Decimal']],
      ['boolean', ['bool', 'boolean', 'Boolean']],
      ['date', ['LocalDate', 'date', 'DateOnly']],
      [
        'datetime',
        [
          'LocalDateTime',
          'Instant',
          'OffsetDateTime',
          'ZonedDateTime',
          'Date',
          'datetime',
          'DateTime',
          'DateTimeOffset',
          'DateTimeImmutable',
          'DateTimeInterface',
          'Carbon',
          'CarbonImmutable',
        ],
      ],
      ['uuid', ['UUID', 'Guid', 'uuid', 'Uuid', 'UuidInterface']],
      [
        'array',
        [
          '[]',
          'List',
          'list',
          'ArrayList',
          'Set',
          'set',
          'HashSet',
          'Collection',
          'Iterable',
          'IEnumerable',
          'ICollection',
          'IList',
          'IReadOnlyList',
          'Array',
          'ReadonlyArray',
          'Sequence',
          'tuple',
          'array',
        ],
      ],
    ] as [FieldKind, string[]][]
  ).flatMap(([kind, names]) => names.map((name) => [name, kind])),
)

/**
 * Wrappers that only say a value may be missing: the kind is the one of what they hold. `Patch` is DB2CRUD's field
 * of an update, which may be left out.
 */
const WRAPPERS = new Set(['Optional', 'Nullable', 'Maybe', 'Patch'])

/** The kind of a type as written, or `null` when it is not known (`object` for a type of the CRUD). */
export function fieldKind(type: TypeRef | null, classes: Set<string>): FieldKind | null {
  if (!type) return null
  const name = simple(type.name)
  if (WRAPPERS.has(name) && type.args.length === 1) return fieldKind(type.args[0], classes)
  // PHP writes `Patch` without what it holds (only its docblock says it): any value
  if (name === 'Patch' && type.args.length === 0) return null
  // `int | None`, `string | null`: the union is read as its only real member
  const kind = KIND_OF_NAME[name]
  if (kind) return kind
  if (classes.has(name)) return 'object'
  return null
}

/** Whether a field may be left out or be null, as its declaration says. */
function optionalField(field: FieldDecl): boolean {
  if (field.optional) return true
  if (field.type?.nullable) return true
  const name = field.type ? simple(field.type.name) : ''
  return WRAPPERS.has(name) || /(\?$|\|\s*(None|null|undefined)\b|^Optional\[)/.test(field.typeText)
}

/** The fields of a type, as the contract writes them: the type as written, its kind and whether it may be missing. */
const fieldsOf = (type: TypeDecl, classes: Set<string>) =>
  type.fields
    .filter((field) => !field.static)
    .map((field) => ({
      name: field.name,
      type: field.typeText || null,
      kind: fieldKind(field.type, classes),
      optional: optionalField(field),
    }))

/** A field of a type, as the contract writes it. */
interface ContractField {
  name: string
  type: string | null
  kind: FieldKind | null
  optional: boolean
}

/** A field of the entity copied into a response: what the entity says of it, or nothing known. */
const entityField = (field: FieldDecl | undefined, classes: Set<string>): Omit<ContractField, 'name'> =>
  field
    ? { type: field.typeText || null, kind: fieldKind(field.type, classes), optional: optionalField(field) }
    : { type: null, kind: null, optional: false }

/** Words in the name of an error type that say its kind (`ProductNotFoundException`, `DuplicateEmailError`). */
const ERROR_WORDS: [DomainErrorKind, RegExp][] = [
  ['notFound', /not ?found|missing|no such/],
  ['conflict', /conflict|duplicate|already exists|exists/],
  ['validation', /validation|invalid|illegal argument/],
]

/** The kind of a declared error type, by its name; `null` when the name does not say it. */
export function errorKindOf(name: string): DomainErrorKind | null {
  const said = words(simple(name)).join(' ')
  return ERROR_WORDS.find(([, pattern]) => pattern.test(said))?.[0] ?? null
}

/**
 * Writes the contract.
 *
 * @param plan What was generated.
 * @param surface The CRUD it was generated over, for the types its signatures use.
 * @param container Where the controllers are registered.
 * @param naming How the generator named each thing.
 */
export function controllerContract(plan: ProjectPlan, surface: CrudSurface, container: ContainerId, naming: ContractNaming): GeneratedFile {
  const classes = new Set([...surface.types.filter((type) => type.kind !== 'enum').map((type) => type.name)])
  const asyncCount = plan.controllers.flatMap((controller) => controller.methods).filter((method) => method.call.async).length
  const total = plan.controllers.flatMap((controller) => controller.methods).length
  // The types the controllers take and return: the responses written, the outside objects and the CRUD's own
  const used = new Map<string, { name: string; origin: 'generated' | 'objects' | 'crud'; module?: string; fields: ContractField[] }>()
  for (const response of plan.responses)
    used.set(response.name, {
      name: response.name,
      origin: 'generated',
      module: naming.responsesModule,
      fields: response.fields.map((pair) => ({
        name: pair.field,
        ...entityField(
          response.entity.fields.find((field) => field.name === pair.entity),
          classes,
        ),
      })),
    })
  for (const method of plan.controllers.flatMap((controller) => controller.methods)) {
    if (method.input)
      used.set(method.input.object.name, {
        name: method.input.object.name,
        origin: 'objects',
        fields: fieldsOf(method.input.object, classes),
      })
    if (method.output.kind === 'object' && method.output.object.declaration)
      used.set(method.output.object.name, {
        name: method.output.object.name,
        origin: 'objects',
        fields: fieldsOf(method.output.object.declaration, classes),
      })
    for (const parameter of method.call.parameters) {
      const declared = parameter.type && surface.types.find((type) => type.name === simple(parameter.type!.name))
      if (declared && declared.kind !== 'enum' && !used.has(declared.name))
        used.set(declared.name, { name: declared.name, origin: 'crud', fields: fieldsOf(declared, classes) })
    }
    const item = returned(method)
    const declared = item && method.output.kind === 'none' ? surface.types.find((type) => type.name === item) : null
    if (declared && !used.has(declared.name))
      used.set(declared.name, { name: declared.name, origin: 'crud', fields: fieldsOf(declared, classes) })
  }
  // The domain errors: the `notFound` the controllers raise, those the CRUD's contract says, and those the
  // signatures declare (`throws DuplicateSkuException`) whose name says their kind
  const notFound: DomainError = { kind: 'notFound', name: naming.notFound.name, module: naming.notFound.module }
  const errorsOf = (method: MethodPlan): DomainError[] => {
    const found: DomainError[] = method.notFound ? [notFound] : []
    found.push(...method.errors)
    for (const thrown of method.call.throws) {
      const kind = errorKindOf(thrown.name)
      const name = simple(thrown.name)
      if (kind) found.push({ kind, name, module: surface.locations[name]?.module ?? '' })
    }
    return found.filter((error, index) => found.findIndex((other) => other.name === error.name && other.kind === error.kind) === index)
  }
  const errors = [notFound, ...plan.controllers.flatMap((controller) => controller.methods.flatMap(errorsOf))].filter(
    (error, index, all) => all.findIndex((other) => other.name === error.name && other.kind === error.kind) === index,
  )
  const contract = {
    format: 'controller-contract',
    version: 1,
    stack: { language: surface.language, container, execution: asyncCount === 0 ? 'sync' : asyncCount === total ? 'async' : 'mixed' },
    paging: paging(plan),
    types: [...used.values()],
    errors,
    controllers: plan.controllers.map((controller) => {
      const { name, module } = naming.controller(controller)
      const key = controller.resource?.key
      return {
        name,
        module,
        calls: controller.component.name,
        resource: controller.resource?.name ?? null,
        key: key ? { fields: key.fields, type: key.type ? simple(key.type.name) : null } : null,
        operations: controller.methods.map((method) => {
          const parameterRoles = roles(method, classes, key?.fields ?? [])
          // The fields a lookup goes by, in the order of its filter parameters
          let filters = 0
          const kinds = [...new Set(errorsOf(method).map((error) => error.kind))]
          return {
            name: naming.method(method),
            kind: method.kind,
            calls: method.call.name,
            async: method.call.async,
            parameters: method.call.parameters.map((parameter, index) => {
              const written = {
                name: method.input && index === method.input.parameter ? 'request' : parameter.name,
                role: parameterRoles[index],
                type: method.input && index === method.input.parameter ? method.input.object.name : parameter.typeText || null,
                kind: method.input && index === method.input.parameter ? ('object' as const) : fieldKind(parameter.type, classes),
                optional: parameter.default !== undefined || parameter.optional === true,
              }
              const field = parameterRoles[index] === 'filter' ? method.by[filters++] : undefined
              return field ? { ...written, field } : written
            }),
            returns: { type: returned(method), shape: method.notFound ? 'one' : method.result.shape },
            errors: kinds,
            ...(method.updates ? { updates: method.updates } : {}),
            // A pending decision, or a field without a value: the method keeps a TODO
            todo: method.todos.length > 0,
          }
        }),
      }
    }),
  }
  return { path: 'controller-contract.json', content: `${JSON.stringify(contract, null, 2)}\n` }
}
