/**
 * The `controller-contract.json` written at the root of every generated project (docs/interoperability.md):
 * the controllers exactly as they were written, so Controller2API can put endpoints on them without reading
 * the code back. It has nothing of HTTP: routes, verbs and status codes are Controller2API's to decide.
 *
 * It is built from the plan, the same for every language; each generator only says how it named things.
 */
import { words } from '../analysis/words.ts'
import type { ParameterDecl, TypeDecl } from '../code/declarations.ts'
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

/** The role of each parameter of a method, by the kind of the method and the types of the CRUD. */
function roles(method: MethodPlan, classes: Set<string>): ParameterRole[] {
  return method.call.parameters.map((parameter: ParameterDecl, index) => {
    if (method.input && index === method.input.parameter) return 'body'
    const type = parameter.type ? simple(parameter.type.name) : ''
    if (PAGING_TYPES.has(type) || PAGING_NAMES.has(words(parameter.name).join(' '))) return 'paging'
    if (classes.has(type) || /^(Partial|Mapping|Record|dict|Map)$/.test(type)) return 'body'
    const keyed = ['get', 'update', 'delete', 'link', 'unlink']
    if (keyed.includes(method.kind) && (index === 0 || ((method.kind === 'link' || method.kind === 'unlink') && index === 1))) return 'key'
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

/** The fields of a type, as the contract writes them. */
const fieldsOf = (type: TypeDecl) =>
  type.fields.filter((field) => !field.static).map((field) => ({ name: field.name, type: field.typeText || null }))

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
  const used = new Map<
    string,
    { name: string; origin: 'generated' | 'objects' | 'crud'; module?: string; fields: { name: string; type: string | null }[] }
  >()
  for (const response of plan.responses)
    used.set(response.name, {
      name: response.name,
      origin: 'generated',
      module: naming.responsesModule,
      fields: response.fields.map((pair) => ({
        name: pair.field,
        type: response.entity.fields.find((field) => field.name === pair.entity)?.typeText ?? null,
      })),
    })
  for (const method of plan.controllers.flatMap((controller) => controller.methods)) {
    if (method.input)
      used.set(method.input.object.name, { name: method.input.object.name, origin: 'objects', fields: fieldsOf(method.input.object) })
    if (method.output.kind === 'object' && method.output.object.declaration)
      used.set(method.output.object.name, {
        name: method.output.object.name,
        origin: 'objects',
        fields: fieldsOf(method.output.object.declaration),
      })
    for (const parameter of method.call.parameters) {
      const declared = parameter.type && surface.types.find((type) => type.name === simple(parameter.type!.name))
      if (declared && declared.kind !== 'enum' && !used.has(declared.name))
        used.set(declared.name, { name: declared.name, origin: 'crud', fields: fieldsOf(declared) })
    }
    const item = returned(method)
    const declared = item && method.output.kind === 'none' ? surface.types.find((type) => type.name === item) : null
    if (declared && !used.has(declared.name)) used.set(declared.name, { name: declared.name, origin: 'crud', fields: fieldsOf(declared) })
  }
  const contract = {
    format: 'controller-contract',
    version: 1,
    stack: { language: surface.language, container, execution: asyncCount === 0 ? 'sync' : asyncCount === total ? 'async' : 'mixed' },
    paging: paging(plan),
    types: [...used.values()],
    errors: [{ kind: 'notFound', name: naming.notFound.name, module: naming.notFound.module }],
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
          const parameterRoles = roles(method, classes)
          return {
            name: naming.method(method),
            kind: method.kind,
            calls: method.call.name,
            async: method.call.async,
            parameters: method.call.parameters.map((parameter, index) => ({
              name: method.input && index === method.input.parameter ? 'request' : parameter.name,
              role: parameterRoles[index],
              type: method.input && index === method.input.parameter ? method.input.object.name : parameter.typeText || null,
              optional: parameter.default !== undefined || parameter.optional === true,
            })),
            returns: { type: returned(method), shape: method.notFound ? 'one' : method.result.shape },
            errors: method.notFound ? ['notFound'] : [],
            // A pending decision, or a field without a value: the method keeps a TODO
            todo: method.todos.length > 0,
          }
        }),
      }
    }),
  }
  return { path: 'controller-contract.json', content: `${JSON.stringify(contract, null, 2)}\n` }
}
