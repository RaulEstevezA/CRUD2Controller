/**
 * The plan of the controllers, the same for every language: which controllers are written, which methods
 * each one has, what each method calls and converts, and the `TODO`s it keeps. Generators only spell the
 * plan in their language; every decision is taken here (docs/architecture.md, "Controller design").
 *
 * - One controller per service. A repository gets one only when no service manages its resource: the
 *   controller then calls it directly and leaves a `TODO` where the service's rules would go.
 * - Each included operation is one method that passes the call on. A `review` or `conflict` the user has
 *   not confirmed is passed on as it is, as `custom`, with a `TODO`: nothing is applied on its own.
 * - An absence (`Optional`, `null`) of a `get` or a `find` becomes the `notFound` error.
 * - The outside objects replace the entity in what a method takes or returns; without them, an entity
 *   returned becomes a response DTO when the settings ask for it.
 */
import type { DomainError, OperationKind, UpdateStyle } from '../analysis/operations.ts'
import type { ResourceInfo } from '../analysis/resource.ts'
import { resultShape, type Result } from '../analysis/shape.ts'
import { operationWords, words } from '../analysis/words.ts'
import type { FieldDecl, TypeDecl, TypeRef } from '../code/declarations.ts'
import type { Design, DesignComponent, DesignOperation } from '../design/design.ts'
import { conversionBetween, type Conversion } from '../objects/conversions.ts'
import type { ObjectMatch } from '../objects/match.ts'
import type { CrudComponent, CrudSurface, Operation } from '../surface/types.ts'
import type { GenerationSettings } from './settings.ts'

/** A field of an object and the field of the entity it takes its value from or gives it to. */
export interface FieldPair {
  /** The field of the object (the request or the response) */
  field: string
  /** The field of the entity; `null` when none matches, which leaves a `TODO` */
  entity: string | null
}

/** How a method turns what it takes into what the CRUD takes: a request object into the entity. */
export interface InputConversion {
  /** Position of the CRUD's parameter the object replaces */
  parameter: number
  object: TypeDecl
  entity: TypeDecl
  /** One pair per entity field: the entity's fields with no value from the object are left out with a `TODO` */
  fields: { entity: string; field: string | null }[]
  /** The conversion of the user's Mapper code that builds the entity, which the controller calls instead */
  mapper: Conversion | null
}

/** How a method turns what the CRUD returns into what the controller returns. */
export type OutputConversion =
  /** Returned as the CRUD gives it */
  | { kind: 'none' }
  /** Into a response object: the generated response DTO, or one the user gave */
  | { kind: 'object'; object: ResponseObject }

/** The object an entity is turned into before it is returned. */
export interface ResponseObject {
  name: string
  entity: TypeDecl
  /** Written by CRUD2Controller (the response DTO), or given by the user */
  generated: boolean
  /** The type as the user wrote it; for a generated one, its fields are the entity's */
  declaration: TypeDecl | null
  fields: FieldPair[]
  /** The conversion of the user's Mapper code that builds it from the entity, which the controller calls instead */
  mapper: Conversion | null
}

export interface MethodPlan {
  /** The words of the controller method's name; each language writes them in its style */
  name: string[]
  /** The operation of the CRUD it calls */
  call: Operation
  /** The fields a `find` or `listByParent` looks rows up by, as the entity names them */
  by: string[]
  /** What the controller does with it: the kind proposed, or `custom` while it waits for review */
  kind: OperationKind
  /** The kind of the design, also when it waits */
  proposed: OperationKind
  /** The state the user did not confirm yet; `null` once it is sure */
  pending: 'review' | 'conflict' | null
  result: Result
  /** Turns an absence of the result into the `notFound` error */
  notFound: boolean
  /** The domain errors the CRUD raises in it and the controller lets pass, when DB2CRUD's contract says them */
  errors: DomainError[]
  /** How an `update` takes its changes, when known */
  updates?: UpdateStyle
  input: InputConversion | null
  output: OutputConversion
  /** Pending decisions written as `TODO`s, as stable codes the generators spell in their language */
  todos: Todo[]
}

/** A decision the generated code leaves to the user, by code so every language says the same. */
export type Todo =
  | { code: 'pending'; state: 'review' | 'conflict'; proposed: OperationKind }
  | { code: 'noService' }
  | { code: 'inputField'; field: string }
  | { code: 'outputField'; field: string }

export interface ControllerPlan {
  /** The words of the controller's name (`product controller`) */
  name: string[]
  component: CrudComponent
  resource: ResourceInfo | null
  /** The words of the field that holds the component (`product service`) */
  dependency: string[]
  /** It calls a repository because there is no service for its resource */
  onlyRepository: boolean
  methods: MethodPlan[]
}

/** The `notFound` error the controllers raise: the CRUD's own, or one written with them. */
export interface NotFoundPlan {
  /** The CRUD's type, when it declares one; `null` writes one next to the controllers */
  existing: TypeDecl | null
}

export interface ProjectPlan {
  controllers: ControllerPlan[]
  /** Response DTOs written for the entities the controllers return */
  responses: ResponseObject[]
  notFound: NotFoundPlan
  /** Components that get no controller, because a service already manages their resource */
  behind: string[]
}

const simple = (name: string) => name.split(/[.\\]/).pop()!

/** The words of a type name as a capitalized name: `product response` gives `ProductResponse`. */
export const pascal = (list: string[]) => list.map((word) => word[0].toUpperCase() + word.slice(1)).join('')

/** Kinds whose controller method is named after the kind when the controller has only one of them. */
const NAMED_BY_KIND: OperationKind[] = ['create', 'get', 'list', 'update', 'delete']

/** Kinds that write: a controller over a repository leaves a `TODO` where the service would check them. */
const WRITES: OperationKind[] = ['create', 'update', 'delete', 'link', 'unlink']

/** Futures and streams a method returns without awaiting them. */
const UNAWAITED = /^(CompletableFuture|CompletionStage|Future|Mono|Flux|Uni|Multi)$/

const waits = (state: DesignOperation['state']) => state === 'review' || state === 'conflict'

/** The words of a component's name without the words of its role: `ProductService` gives `product`. */
function baseWords(component: CrudComponent, resource: ResourceInfo | null): string[] {
  if (resource) return words(resource.name)
  const list = words(component.name)
  while (list.length > 1 && /^(service|services|repository|repo|dao|manager|store|impl)$/.test(list.at(-1)!)) list.pop()
  return list
}

/** Finds the CRUD's error for a missing row: `NotFoundException`, `NotFoundError`, `EntityNotFound`. */
function findNotFound(surface: CrudSurface): TypeDecl | null {
  const candidates = surface.types.filter(
    (type) => type.kind === 'class' && /^(NotFound|EntityNotFound|ResourceNotFound)(Exception|Error)?$/.test(type.name),
  )
  return candidates[0] ?? null
}

/** The entity fields an object's fields take their values from, by the relation of the objects stage. */
function pairs(match: ObjectMatch): FieldPair[] {
  return match.fields.map((field) => ({ field: field.field, entity: field.target }))
}

/** Words that say which operation a request is for: `CreateProductRequest` is for `create`. */
const REQUEST_VERBS: Partial<Record<OperationKind, string[]>> = {
  create: ['create', 'new', 'add'],
  update: ['update', 'edit', 'patch', 'change'],
}

/** The request object a method takes instead of an entity parameter, when the user gave one for it. */
function inputFor(
  operation: Operation,
  kind: OperationKind,
  resource: ResourceInfo | null,
  requests: ObjectMatch[],
  conversions: Conversion[],
): InputConversion | null {
  const entity = resource?.type
  if (!entity || requests.length === 0) return null
  const parameter = operation.parameters.findIndex((item) => item.type !== null && simple(item.type.name) === entity.name)
  if (parameter < 0) return null
  // A request named for one kind goes to that kind; one named for none goes to every method that takes the entity
  const forKind = requests.filter((match) => words(match.object.name).some((word) => REQUEST_VERBS[kind]?.includes(word)))
  const general = requests.filter(
    (match) => !Object.values(REQUEST_VERBS).some((verbs) => words(match.object.name).some((word) => verbs.includes(word))),
  )
  const chosen = forKind.length > 0 ? forKind : general
  // Two requests for the same method: the user chooses, the entity stays
  if (chosen.length !== 1) return null
  const object = chosen[0]
  const byEntity = new Map(object.fields.filter((field) => field.target).map((field) => [field.target!, field.field]))
  return {
    parameter,
    object: object.object,
    entity,
    fields: entity.fields
      .filter((field) => !field.static)
      .map((field) => ({ entity: field.name, field: byEntity.get(field.name) ?? null })),
    mapper: conversionBetween(conversions, object.object.name, entity.name),
  }
}

/** Whether a result carries the resource's entity, which a response object replaces. */
function returnsEntity(result: Result, resource: ResourceInfo | null): boolean {
  return !!resource?.type && result.item !== null && simple(result.item.name) === resource.type.name && result.shape !== 'none'
}

/** The name of the controller method: the kind when it is the only one of its kind, else the operation's own name. */
function methodNames(operations: { operation: Operation; kind: OperationKind; pending: boolean; by: string[] }[]): string[][] {
  const count = (kind: OperationKind) => operations.filter((item) => item.kind === kind && !item.pending).length
  const proposed = operations.map(({ operation, kind, pending, by }) => {
    if (pending) return operationWords(operation.name)
    if (NAMED_BY_KIND.includes(kind) && count(kind) === 1) return [kind]
    // `listProductsByCategoryId` and `findBySku` say their fields: `listByCategoryId`, `findBySku`
    if ((kind === 'find' || kind === 'listByParent') && by.length > 0)
      return [
        kind === 'find' ? 'find' : 'list',
        'by',
        ...by.flatMap((field, index) => (index === 0 ? words(field) : ['and', ...words(field)])),
      ]
    return operationWords(operation.name)
  })
  // A name of fields that another method already has goes back to the operation's own
  const names = proposed.map((name, index) =>
    proposed.filter((other) => other.join(' ') === name.join(' ')).length > 1 && name.includes('by')
      ? operationWords(operations[index].operation.name)
      : name,
  )
  // Overloads of one name (`findAll()` and `findAll(Sort)`): the types of their parameters tell them apart
  return names.map((name, index) => {
    const same = names.filter((other) => other.join(' ') === name.join(' '))
    if (same.length === 1) return name
    const types = operations[index].operation.parameters.flatMap((parameter) => words(simple(parameter.type?.name ?? parameter.name)))
    return types.length > 0 ? [...name, 'with', ...types] : name
  })
}

interface PlanInput {
  surface: CrudSurface
  design: Design
  objects: ObjectMatch[]
  /** The conversions of the user's Mapper code, when given */
  conversions?: Conversion[]
  settings: GenerationSettings
}

/** Builds the plan of every controller from the design, the outside objects and the settings. */
export function planProject({ surface, design, objects, conversions = [], settings }: PlanInput): ProjectPlan {
  const servedResources = new Set(
    design.components
      .filter((item) => item.component.role === 'service' && item.analysis.resource)
      .map((item) => item.analysis.resource!.name),
  )
  const behind: string[] = []
  const chosen: DesignComponent[] = []
  for (const item of design.components) {
    const resource = item.analysis.resource
    if (item.component.role === 'repository' && resource && servedResources.has(resource.name)) behind.push(item.component.name)
    else if (item.operations.some((operation) => operation.included)) chosen.push(item)
  }

  const classes = new Set(surface.types.filter((type) => type.kind === 'class').map((type) => type.name))
  const refersToEntity = (type: TypeRef | null): boolean => !!type && (classes.has(simple(type.name)) || type.args.some(refersToEntity))
  const responses = new Map<string, ResponseObject>()
  const takenNames = new Set([...surface.types.map((type) => type.name), ...objects.map((match) => match.object.name)])
  /** The generated response DTO of an entity, written once for all its controllers. */
  const responseOf = (entity: TypeDecl): ResponseObject => {
    let response = responses.get(entity.name)
    if (!response) {
      const base = words(entity.name)
      const name = [['response'], ['result'], ['view']]
        .map((ending) => pascal([...base, ...ending]))
        .find((candidate) => !takenNames.has(candidate))!
      // Relations to other entities are left out: a response carries values, not the entities behind them
      const fields = entity.fields
        .filter((field: FieldDecl) => !field.static && !refersToEntity(field.type))
        .map((field) => ({ field: field.name, entity: field.name }))
      response = { name, entity, generated: true, declaration: null, fields, mapper: null }
      responses.set(entity.name, response)
    }
    return response
  }

  // Controller names: the resource's, or the component's when two components share a resource
  const nameCount = new Map<string, number>()
  for (const item of chosen) {
    const key = baseWords(item.component, item.analysis.resource).join(' ')
    nameCount.set(key, (nameCount.get(key) ?? 0) + 1)
  }

  const controllers = chosen.map((item): ControllerPlan => {
    const { component } = item
    const resource = item.analysis.resource
    const base = baseWords(component, resource)
    const shared = (nameCount.get(base.join(' ')) ?? 0) > 1
    const name = shared
      ? [...words(component.name).filter((word) => !/^(service|repository|repo|dao)$/.test(word)), 'controller']
      : [...base, 'controller']
    const onlyRepository = component.role === 'repository'
    const mine = objects.filter((match) => match.component === component.name)
    // Requests the user gave for this component, sure of their component; responses the same
    const requests = mine.filter((match) => match.direction !== 'out' && match.confidence !== 'conflict')
    const responseObjects = mine.filter((match) => match.direction !== 'in' && match.confidence !== 'conflict')
    const userResponse =
      responseObjects.length === 1 && resource?.type
        ? ({
            name: responseObjects[0].object.name,
            entity: resource.type,
            generated: false,
            declaration: responseObjects[0].object,
            fields: pairs(responseObjects[0]),
            mapper: conversionBetween(conversions, resource.type.name, responseObjects[0].object.name),
          } satisfies ResponseObject)
        : null

    const included = item.operations.filter((operation) => operation.included)
    const named = methodNames(
      included.map((operation) => ({
        operation: operation.analysis.operation,
        kind: operation.kind,
        pending: waits(operation.state),
        by: operation.kind === operation.analysis.kind ? (operation.analysis.by ?? []) : [],
      })),
    )
    const methods = included.map((operation, index): MethodPlan => {
      const call = operation.analysis.operation
      const pending = waits(operation.state) ? (operation.state as 'review' | 'conflict') : null
      const kind: OperationKind = pending ? 'custom' : operation.kind
      const result = resultShape(call.returns)
      // A future the language does not await (`CompletableFuture` in Java) is returned as it comes
      const unawaited = !call.async && call.returns !== null && UNAWAITED.test(simple(call.returns.name))
      const todos: Todo[] = []
      if (pending) todos.push({ code: 'pending', state: pending, proposed: operation.kind })
      if (onlyRepository && WRITES.includes(kind)) todos.push({ code: 'noService' })
      const input = pending ? null : inputFor(call, kind, resource, requests, conversions)
      // A conversion of Mapper gives every field its value: nothing is left to the user
      if (input && !input.mapper)
        for (const field of input.fields) if (field.field === null) todos.push({ code: 'inputField', field: field.entity })
      let output: OutputConversion = { kind: 'none' }
      if (!pending && !unawaited && returnsEntity(result, resource)) {
        if (userResponse) output = { kind: 'object', object: userResponse }
        else if (settings.response === 'dto' && resource!.type!.fields.length > 0)
          output = { kind: 'object', object: responseOf(resource!.type!) }
      }
      if (output.kind === 'object' && !output.object.mapper)
        for (const field of output.object.fields) if (field.entity === null) todos.push({ code: 'outputField', field: field.field })
      // What the contract says of the operation holds while the user keeps its kind
      const kept = !pending && operation.kind === operation.analysis.kind
      const method: MethodPlan = {
        name: named[index],
        call,
        by: operation.kind === operation.analysis.kind ? (operation.analysis.by ?? []) : [],
        kind,
        proposed: operation.kind,
        pending,
        result,
        notFound: !pending && !unawaited && (kind === 'get' || kind === 'find') && result.shape === 'optional',
        errors: kept ? (operation.analysis.errors ?? []) : [],
        input,
        output,
        todos,
      }
      if (kept && kind === 'update' && operation.analysis.updates) method.updates = operation.analysis.updates
      return method
    })
    return {
      name,
      component,
      resource,
      dependency: words(component.name),
      onlyRepository,
      methods,
    }
  })

  return { controllers, responses: [...responses.values()], notFound: { existing: findNotFound(surface) }, behind }
}
