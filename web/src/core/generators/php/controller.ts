/**
 * The PHP controller of a plan: a final class that receives its service (or repository) as a promoted
 * constructor property, with one public method per planned method. Each one passes the call on and only
 * converts what the plan says: a request into the entity, a `null` into `NotFoundException`, an entity into
 * its response.
 */
import { camel, words } from '../../analysis/words.ts'
import type { FieldDecl, TypeDecl, TypeRef } from '../../code/declarations.ts'
import { lines, LINE_WIDTH, wrap, type Lines } from '../text.ts'
import { pascal, type ControllerPlan, type InputConversion, type MethodPlan, type ResponseObject } from '../plan.ts'
import { article, describeMethod, todoText } from '../texts.ts'
import type { GeneratorInput } from '../types.ts'
import { PhpUses } from './uses.ts'

const simple = (name: string) => name.split('\\').pop()!

export interface PhpProject {
  input: GeneratorInput
  namespaceOf: (controller: ControllerPlan) => string
  notFound: { name: string; create: (resource: string, key: string) => string }
}

export const controllerName = (controller: ControllerPlan) => pascal(controller.name)
export const propertyName = (controller: ControllerPlan) => camel(controller.dependency)
export const methodName = (method: MethodPlan) => camel(method.name)

/** A docblock: on one line when it fits, else wrapped. */
export function docblock(text: string, indent: string, tags: string[] = []): string[] {
  const single = `${indent}/** ${text} */`
  if (single.length <= LINE_WIDTH && tags.length === 0) return [single]
  return [
    `${indent}/**`,
    ...wrap(text, LINE_WIDTH - indent.length - 3).map((line) => `${indent} * ${line}`),
    ...(tags.length > 0 ? [`${indent} *`, ...tags.map((tag) => `${indent} * ${tag}`)] : []),
    `${indent} */`,
  ]
}

/** Whether a property can be read from outside its class: public, or with a getter. */
function reader(type: TypeDecl, variable: string, field: FieldDecl): string | null {
  const getter = type.methods.find(
    (method) => !method.private && method.parameters.length === 0 && method.name.toLowerCase() === `get${field.name}`.toLowerCase(),
  )
  if (getter) return `$${variable}->${getter.name}()`
  return field.public !== false && !field.static ? `$${variable}->${field.name}` : null
}

/**
 * The expression that builds an object from values: through its constructor when it takes the fields
 * (`new Product(name: $request->name)`), else `new X()` and its public properties set one by one.
 */
export function buildObject(type: TypeDecl, variable: string, values: Map<string, string>): { lines: string[]; unset: string[] } {
  const constructor = type.methods.find((method) => method.constructor)
  if (constructor && constructor.parameters.length > 0) {
    // Named arguments: a parameter without a value keeps its default, or gets null with a TODO the caller writes
    const args = constructor.parameters
      .filter((parameter) => values.has(parameter.name) || parameter.default === undefined)
      .map((parameter) => `${parameter.name}: ${values.get(parameter.name) ?? 'null'}`)
    const single = `$${variable} = new ${type.name}(${args.join(', ')});`
    if (single.length + 8 <= LINE_WIDTH || args.length < 2) return { lines: [single], unset: [] }
    return { lines: [`$${variable} = new ${type.name}(`, ...args.map((arg) => `    ${arg},`), ');'], unset: [] }
  }
  const result = [`$${variable} = new ${type.name}();`]
  const unset: string[] = []
  for (const field of type.fields.filter((item) => !item.static)) {
    const value = values.get(field.name)
    if (value === undefined) continue
    const setter = type.methods.find(
      (method) => !method.private && method.parameters.length === 1 && method.name.toLowerCase() === `set${field.name}`.toLowerCase(),
    )
    if (setter) result.push(`$${variable}->${setter.name}(${value});`)
    else if (field.public !== false && field.readonly !== true) result.push(`$${variable}->${field.name} = ${value};`)
    else unset.push(field.name)
  }
  return { lines: result, unset }
}

/** `return new X(...)` when the object is built at once, else the statements and `return $x;`. */
export function returnObject(variable: string, built: { lines: string[] }): string[] {
  const atOnce = built.lines.length === 1 || built.lines.at(-1) === ');'
  // A blank line before the return of several statements, as PSR-12 tools leave it
  if (!atOnce) return [...built.lines, '', `return $${variable};`]
  return [built.lines[0].replace(`$${variable} = `, 'return '), ...built.lines.slice(1)]
}

/** The values of a response read from the entity in `variable`, with the `TODO`s of those it cannot. */
export function responseValues(response: ResponseObject, variable: string): { values: Map<string, string>; todos: string[] } {
  const values = new Map<string, string>()
  const todos: string[] = []
  for (const pair of response.fields) {
    const source = pair.entity === null ? null : response.entity.fields.find((field) => field.name === pair.entity)!
    const read = source ? reader(response.entity, variable, source) : null
    if (!source) todos.push(`// TODO: ${pair.field} gets no value: ${response.entity.name} has no field for it.`)
    else if (!read) todos.push(`// TODO: ${pair.field} gets no value: ${pair.entity} of ${response.entity.name} cannot be read.`)
    else values.set(pair.field, read)
  }
  return { values, todos }
}

/** The callable that turns an entity into its response: `ProductResponse::fromEntity(...)`. */
function converter(response: ResponseObject): string {
  if (response.mapper && response.mapper.call.kind !== 'function') return `${response.mapper.call.owner}::${response.mapper.call.name}(...)`
  return response.generated ? `${response.name}::fromEntity(...)` : `self::to${response.name}(...)`
}
const convert = (response: ResponseObject, value: string) => converter(response).replace(/\(\.\.\.\)$/, `(${value})`)

/** Whether a page type can turn its rows into something else: one the CRUD gives a `map`. */
function pageMaps(type: TypeRef, project: PhpProject): boolean {
  return project.input.surface.types.some(
    (candidate) => candidate.name === simple(type.name) && candidate.methods.some((method) => method.name === 'map'),
  )
}

/** The statements, the return type and its docblock tag of one method. */
function body(
  controller: ControllerPlan,
  method: MethodPlan,
  project: PhpProject,
  uses: PhpUses,
): { returns: string; tag: string | null; lines: string[] } {
  const { call, result, input, output } = method
  const args = call.parameters.map((parameter, index) =>
    input && index === input.parameter
      ? input.mapper && input.mapper.call.kind !== 'function'
        ? `${uses.name(input.mapper.call.owner)}::${input.mapper.call.name}($request)`
        : `self::to${input.entity.name}($request)`
      : `${parameter.variadic ? '...' : ''}$${parameter.name}`,
  )
  // A conversion of Mapper's code from the entity, used where the response would be built
  if (output.kind === 'object' && output.object.mapper && output.object.mapper.call.kind !== 'function')
    uses.name(output.object.mapper.call.owner)
  const invocation = `$this->${propertyName(controller)}->${call.name}(${args.join(', ')})`
  uses.type(call.returns)
  const declared = call.returnsText || 'mixed'
  if (result.shape === 'none') return { returns: declared === 'mixed' ? 'void' : declared, tag: null, lines: [`${invocation};`] }
  const response = output.kind === 'object' ? output.object : null
  if (response && !response.generated) uses.name(response.name)
  if (method.notFound) {
    uses.name(project.notFound.name)
    const names = call.parameters.map((parameter) => `$${parameter.name}`)
    const key = names.length === 1 ? names[0] : `[${names.join(', ')}]`
    const item = result.item ? simple(result.item.name) : 'mixed'
    const found = `${invocation} ?? throw ${project.notFound.create(controller.resource?.name ?? controller.component.name, key)}`
    if (!response) return { returns: item, tag: null, lines: [`return ${found};`] }
    return { returns: response.name, tag: null, lines: [`$found = ${found};`, '', `return ${convert(response, '$found')};`] }
  }
  if (!response || !call.returns) return { returns: declared, tag: null, lines: [`return ${invocation};`] }
  switch (result.shape) {
    case 'one':
      return { returns: response.name, tag: null, lines: [`return ${convert(response, invocation)};`] }
    case 'optional':
      return {
        returns: `?${response.name}`,
        tag: null,
        lines: [`$found = ${invocation};`, '', `return $found === null ? null : ${convert(response, '$found')};`],
      }
    case 'many':
      // An array is mapped as it is; any other iterable is spread into one first
      return {
        returns: 'array',
        tag: `@return list<${response.name}>`,
        lines: [`return array_map(${converter(response)}, ${call.returnsText === 'array' ? invocation : `[...${invocation}]`});`],
      }
    case 'page':
      if (pageMaps(call.returns, project)) {
        return {
          returns: simple(call.returns.name),
          tag: `@return ${simple(call.returns.name)}<${response.name}>`,
          lines: [`return ${invocation}->map(${converter(response)});`],
        }
      }
      return {
        returns: declared,
        tag: null,
        lines: [
          `// TODO: the rows are returned as entities: ${simple(call.returns.name)} has no map to turn them into ${response.name}.`,
          `return ${invocation};`,
        ],
      }
  }
}

/** One public method of the controller. */
function methodText(controller: ControllerPlan, method: MethodPlan, project: PhpProject, uses: PhpUses): Lines {
  const parameters = method.call.parameters.map((parameter, index) => {
    if (method.input && index === method.input.parameter) return `${uses.name(method.input.object.name)} $request`
    uses.type(parameter.type)
    const type = parameter.typeText !== '' ? `${parameter.typeText} ` : ''
    const value = parameter.default !== undefined ? ` = ${parameter.default}` : ''
    return `${type}${parameter.variadic ? '...' : ''}$${parameter.name}${value}`
  })
  const { returns, tag, lines: statements } = body(controller, method, project, uses)
  const todos = method.todos
    .filter((todo) => todo.code === 'pending' || todo.code === 'noService')
    .map((todo) => `// ${todoText(todo, method)}`)
  return [
    '',
    ...docblock(
      `${describeMethod(controller, method, project.notFound.name)} Calls ${controller.component.name}::${method.call.name}.`,
      '    ',
      tag ? [tag] : [],
    ),
    `    public function ${methodName(method)}(${parameters.join(', ')}): ${returns}`,
    '    {',
    ...todos.map((todo) => `        ${todo}`),
    ...statements.map((statement) => (statement === '' ? '' : `        ${statement}`)),
    '    }',
  ]
}

/** The private helper that builds the entity from a request. */
function entityHelperText(input: InputConversion, uses: PhpUses): Lines {
  uses.name(input.entity.name)
  uses.name(input.object.name)
  const values = new Map<string, string>()
  const todos: string[] = []
  for (const pair of input.fields) {
    const source = pair.field === null ? null : input.object.fields.find((field) => field.name === pair.field)!
    const read = source ? reader(input.object, 'request', source) : null
    if (!source) todos.push(`// TODO: ${pair.entity} gets no value: ${input.object.name} has no field for it.`)
    else if (!read) todos.push(`// TODO: ${pair.entity} gets no value: ${pair.field} of ${input.object.name} cannot be read.`)
    else values.set(pair.entity, read)
  }
  const variable = camel(words(input.entity.name))
  const built = buildObject(input.entity, variable, values)
  for (const field of built.unset) todos.push(`// TODO: ${field} cannot be set: ${input.entity.name} does not let it be set from outside.`)
  return [
    '',
    ...docblock(`The ${input.entity.name} ${article(input.object.name)} describes.`, '    '),
    `    private static function to${input.entity.name}(${input.object.name} $request): ${input.entity.name}`,
    '    {',
    ...todos.map((todo) => `        ${todo}`),
    ...returnObject(variable, built).map((line) => (line === '' ? '' : `        ${line}`)),
    '    }',
  ]
}

/** The private helper that builds a response object the user gave from the entity. */
function responseHelperText(response: ResponseObject, uses: PhpUses): Lines {
  const declaration = response.declaration as TypeDecl
  uses.name(response.entity.name)
  const variable = camel(words(response.entity.name))
  const { values, todos } = responseValues(response, variable)
  const built = buildObject(declaration, 'response', values)
  for (const field of built.unset) todos.push(`// TODO: ${field} cannot be set: ${response.name} does not let it be set from outside.`)
  return [
    '',
    ...docblock(`The ${response.name} of ${article(response.entity.name)}.`, '    '),
    `    private static function to${response.name}(${response.entity.name} $${variable}): ${response.name}`,
    '    {',
    ...todos.map((todo) => `        ${todo}`),
    ...returnObject('response', built).map((line) => (line === '' ? '' : `        ${line}`)),
    '    }',
  ]
}

/** The source of a controller class. */
export function controllerFile(controller: ControllerPlan, project: PhpProject): string {
  const namespace = project.namespaceOf(controller)
  const uses = new PhpUses(namespace, project.input.surface, project.input.objects)
  const name = controllerName(controller)
  const component = uses.name(controller.component.name)
  const methods = controller.methods.map((method) => methodText(controller, method, project, uses))
  // A conversion of Mapper's code takes the place of a helper
  const inputs = new Map(
    controller.methods.filter((method) => method.input && !method.input.mapper).map((method) => [method.input!.object.name, method.input!]),
  )
  const responses = new Map(
    controller.methods.flatMap((method) =>
      method.output.kind === 'object' && !method.output.object.generated && !method.output.object.mapper
        ? [[method.output.object.name, method.output.object] as const]
        : [],
    ),
  )
  const helpers = [
    ...[...inputs.values()].map((input) => entityHelperText(input, uses)),
    ...[...responses.values()].map((response) => responseHelperText(response, uses)),
  ]
  const role = controller.onlyRepository ? `${component}, as there is no service for it,` : component
  const subject = controller.resource ? controller.resource.name : controller.component.name
  const useLines = uses.lines()
  return `${lines(
    '<?php',
    '',
    'declare(strict_types=1);',
    '',
    namespace !== '' && `namespace ${namespace};`,
    namespace !== '' && '',
    useLines,
    useLines.length > 0 && '',
    docblock(
      `Entry point of the operations on ${subject}: takes what the caller gives, calls ${role} and returns its result. It has nothing of HTTP: the endpoints go on top of it.`,
      '',
    ),
    `final class ${name}`,
    '{',
    `    public function __construct(private readonly ${component} $${propertyName(controller)})`,
    '    {',
    '    }',
    methods,
    helpers,
    '}',
  )}\n`
}
