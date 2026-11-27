/**
 * The C# controller of a plan: a class that receives its service (or repository) through the constructor,
 * with one public method per planned method, named with `Async` when it awaits the CRUD. Each one passes the
 * call on and only converts what the plan says: a request into the entity, a `null` into
 * `NotFoundException`, an entity into its response.
 */
import { words } from '../../analysis/words.ts'
import type { FieldDecl, TypeDecl, TypeRef } from '../../code/declarations.ts'
import { lines, LINE_WIDTH, type Lines } from '../text.ts'
import { pascal, type ControllerPlan, type InputConversion, type MethodPlan, type ResponseObject } from '../plan.ts'
import { article, describeMethod, todoText } from '../texts.ts'
import type { GeneratorInput } from '../types.ts'
import { csharpType, CSharpUsings, VALUE_TYPES } from './types.ts'

const simple = (name: string) => name.split('.').pop()!

const camelOf = (list: string[]) => list.map((word, index) => (index === 0 ? word : word[0].toUpperCase() + word.slice(1))).join('')

export interface CSharpProject {
  input: GeneratorInput
  namespaceOf: (controller: ControllerPlan) => string
  notFound: { name: string; create: (resource: string, key: string) => string }
}

export const controllerName = (controller: ControllerPlan) => pascal(controller.name)

/** The field that holds the component: `_productService`. */
export const fieldName = (controller: ControllerPlan) => `_${camelOf(controller.dependency)}`

/** The constructor parameter that receives it: `productService`. */
export const parameterName = (controller: ControllerPlan) => camelOf(controller.dependency)

/** The method's name: `Create`, `GetAsync`, `ListByCategoryIdAsync`. */
export const methodName = (method: MethodPlan) => `${pascal(method.name)}${method.call.async ? 'Async' : ''}`

/** An XML documentation comment, on one line. */
export const summary = (text: string, indent: string) =>
  `${indent}/// <summary>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</summary>`

/** Whether a property can be read from outside its type. */
const readable = (field: FieldDecl) => field.public !== false && !field.static

/** Whether an object initializer can set a property. */
const settable = (field: FieldDecl) => field.public !== false && !field.static && field.readonly !== true

/** The value of a property when there is nothing to put in it. */
const emptyValue = (field: FieldDecl) => (field.type && VALUE_TYPES.has(field.type.name) && !field.type.nullable ? 'default' : 'default!')

/**
 * The expression that builds an object from values: `new T(a, b)` for a positional record or a primary
 * constructor, else `new T { A = a, B = b }`.
 *
 * @returns The expression and the fields that could not be set although they had a value.
 */
export function buildObject(type: TypeDecl, values: Map<string, string>, indent: string): { text: string; unset: string[] } {
  const fields = type.fields.filter((field) => !field.static)
  const constructor = type.methods.find((method) => method.constructor && method.parameters.length > 0)
  const positional = type.kind === 'record' && constructor
  const args = (list: string[]) => {
    const single = list.join(', ')
    return single.length + indent.length + 20 <= LINE_WIDTH
      ? single
      : `\n${list.map((item) => `${indent}    ${item}`).join(',\n')}\n${indent}`
  }
  if (positional) {
    const list = constructor.parameters.map((parameter) => {
      const field = fields.find((candidate) => candidate.name === parameter.name)
      return values.get(parameter.name) ?? (field ? emptyValue(field) : 'default!')
    })
    return { text: `new ${type.name}(${args(list)})`, unset: [] }
  }
  const unset: string[] = []
  const assignments: string[] = []
  for (const field of fields) {
    const value = values.get(field.name)
    if (value === undefined) continue
    if (settable(field)) assignments.push(`${field.name} = ${value}`)
    else unset.push(field.name)
  }
  if (assignments.length === 0) return { text: `new ${type.name}()`, unset }
  const single = `new ${type.name} { ${assignments.join(', ')} }`
  if (single.length + indent.length + 8 <= LINE_WIDTH) return { text: single, unset }
  return { text: `new ${type.name}\n${indent}{\n${assignments.map((item) => `${indent}    ${item},`).join('\n')}\n${indent}}`, unset }
}

/** The values of a response read from the entity in `variable`, with the `TODO`s of those it cannot. */
export function responseValues(response: ResponseObject, variable: string): { values: Map<string, string>; todos: string[] } {
  const values = new Map<string, string>()
  const todos: string[] = []
  for (const pair of response.fields) {
    const source = pair.entity === null ? null : response.entity.fields.find((field) => field.name === pair.entity)!
    if (!source) todos.push(`// TODO: ${pair.field} gets no value: ${response.entity.name} has no field for it.`)
    else if (!readable(source))
      todos.push(`// TODO: ${pair.field} gets no value: ${pair.entity} of ${response.entity.name} cannot be read.`)
    else values.set(pair.field, `${variable}.${source.name}`)
  }
  return { values, todos }
}

/** The name of the conversion of an entity into a response: `ProductResponse.From`, or a helper for one the user gave. */
function convert(response: ResponseObject, usings: CSharpUsings): string {
  // A conversion of Mapper's code: a static method, extension methods too, called as a method group
  if (response.mapper && response.mapper.call.kind !== 'function')
    return `${usings.name(response.mapper.call.owner)}.${response.mapper.call.name}`
  return response.generated ? `${response.name}.From` : `To${response.name}`
}

/** Whether a page type can turn its rows into something else: one the CRUD gives a `Map`. */
function pageMaps(type: TypeRef, project: CSharpProject): boolean {
  return project.input.surface.types.some(
    (candidate) => candidate.name === simple(type.name) && candidate.methods.some((method) => method.name === 'Map'),
  )
}

/** The type of the value a method gives, without the task around it. */
const valueOf = (type: TypeRef, async: boolean) =>
  async && simple(type.name).replace(/^ValueTask$/, 'Task') === 'Task' ? (type.args[0] ?? null) : type

/** A type with its item replaced by another: `Page<Product>` to `Page<ProductResponse>`. */
const withItem = (type: TypeRef, item: string) => `${type.name}<${item}>`

/** The statements and the return type of one method. */
function body(
  controller: ControllerPlan,
  method: MethodPlan,
  project: CSharpProject,
  usings: CSharpUsings,
): { returns: string; lines: string[] } {
  const { call, result, input, output } = method
  const args = call.parameters.map((parameter, index) =>
    input && index === input.parameter
      ? input.mapper && input.mapper.call.kind !== 'function'
        ? `${usings.name(input.mapper.call.owner)}.${input.mapper.call.name}(request)`
        : `To${input.entity.name}(request)`
      : parameter.name,
  )
  const awaited = call.async ? 'await ' : ''
  const invocation = `${awaited}${fieldName(controller)}.${call.name}(${args.join(', ')})`
  const declared = call.returns ? usings.type(call.returns) : 'void'
  const task = (type: string) => (call.async ? `Task<${type}>` : type)
  if (result.shape === 'none' || !call.returns) return { returns: call.async ? 'Task' : declared, lines: [`${invocation};`] }
  const value = valueOf(call.returns, call.async)
  const response = output.kind === 'object' ? output.object : null
  if (response && !response.generated) usings.name(response.name)
  if (method.notFound) {
    usings.name(project.notFound.name)
    const names = call.parameters.map((parameter) => parameter.name)
    const key = names.length === 1 ? names[0] : `new object[] { ${names.join(', ')} }`
    const item = result.item ? csharpType({ ...result.item, nullable: false }) : 'object'
    const throwing = `${invocation} ?? throw ${project.notFound.create(controller.resource?.name ?? controller.component.name, key)}`
    if (!response) return { returns: task(item), lines: [`return ${throwing};`] }
    return { returns: task(response.name), lines: [`var found = ${throwing};`, `return ${convert(response, usings)}(found);`] }
  }
  if (!response || !value) return { returns: declared, lines: [`return ${invocation};`] }
  switch (result.shape) {
    case 'one':
      return { returns: task(response.name), lines: [`return ${convert(response, usings)}(${invocation});`] }
    case 'optional':
      return {
        returns: task(`${response.name}?`),
        lines: [`var found = ${invocation};`, `return found is null ? null : ${convert(response, usings)}(found);`],
      }
    case 'many':
      return { returns: task(`List<${response.name}>`), lines: [`return (${invocation}).Select(${convert(response, usings)}).ToList();`] }
    case 'page':
      if (pageMaps(value, project))
        return { returns: task(withItem(value, response.name)), lines: [`return (${invocation}).Map(${convert(response, usings)});`] }
      return {
        returns: declared,
        lines: [
          `// TODO: the rows are returned as entities: ${simple(value.name)} has no Map to turn them into ${response.name}.`,
          `return ${invocation};`,
        ],
      }
  }
}

/** One public method of the controller. */
function methodText(controller: ControllerPlan, method: MethodPlan, project: CSharpProject, usings: CSharpUsings): Lines {
  const parameters = method.call.parameters.map((parameter, index) => {
    if (method.input && index === method.input.parameter) return `${usings.name(method.input.object.name)} request`
    const type = parameter.type ? usings.type(parameter.type) : parameter.typeText
    const value = parameter.default !== undefined ? ` = ${parameter.default}` : ''
    return `${parameter.variadic ? 'params ' : ''}${type} ${parameter.name}${value}`
  })
  const { returns, lines: statements } = body(controller, method, project, usings)
  const todos = method.todos
    .filter((todo) => todo.code === 'pending' || todo.code === 'noService')
    .map((todo) => `// ${todoText(todo, method)}`)
  return [
    '',
    summary(`${describeMethod(controller, method, project.notFound.name)} Calls ${controller.component.name}.${method.call.name}.`, '    '),
    `    public ${method.call.async ? 'async ' : ''}${returns} ${methodName(method)}(${parameters.join(', ')})`,
    '    {',
    ...todos.map((todo) => `        ${todo}`),
    ...statements.flatMap((statement) => statement.split('\n').map((line) => `        ${line}`)),
    '    }',
  ]
}

/** The private helper that builds the entity from a request. */
function entityHelperText(input: InputConversion, usings: CSharpUsings): Lines {
  usings.name(input.entity.name)
  usings.name(input.object.name)
  const values = new Map<string, string>()
  const todos: string[] = []
  for (const pair of input.fields) {
    const source = pair.field === null ? null : input.object.fields.find((field) => field.name === pair.field)!
    if (!source) todos.push(`// TODO: ${pair.entity} gets no value: ${input.object.name} has no field for it.`)
    else if (!readable(source)) todos.push(`// TODO: ${pair.entity} gets no value: ${pair.field} of ${input.object.name} cannot be read.`)
    else values.set(pair.entity, `request.${source.name}`)
  }
  const built = buildObject(input.entity, values, '        ')
  for (const field of built.unset) todos.push(`// TODO: ${field} cannot be set: ${input.entity.name} does not let it be set from outside.`)
  return [
    '',
    summary(`The ${input.entity.name} ${article(input.object.name)} describes.`, '    '),
    `    private static ${input.entity.name} To${input.entity.name}(${input.object.name} request)`,
    '    {',
    ...todos.map((todo) => `        ${todo}`),
    ...`return ${built.text};`.split('\n').map((line) => `        ${line}`),
    '    }',
  ]
}

/** The private helper that builds a response object the user gave from the entity. */
function responseHelperText(response: ResponseObject, usings: CSharpUsings): Lines {
  const declaration = response.declaration as TypeDecl
  usings.name(response.entity.name)
  const variable = camelOf(words(response.entity.name))
  const { values, todos } = responseValues(response, variable)
  const built = buildObject(declaration, values, '        ')
  for (const field of built.unset) todos.push(`// TODO: ${field} cannot be set: ${response.name} does not let it be set from outside.`)
  return [
    '',
    summary(`The ${response.name} of ${article(response.entity.name)}.`, '    '),
    `    private static ${response.name} To${response.name}(${response.entity.name} ${variable})`,
    '    {',
    ...todos.map((todo) => `        ${todo}`),
    ...`return ${built.text};`.split('\n').map((line) => `        ${line}`),
    '    }',
  ]
}

/** The source of a controller class. */
export function controllerFile(controller: ControllerPlan, project: CSharpProject): string {
  const namespace = project.namespaceOf(controller)
  const usings = new CSharpUsings(namespace, project.input.surface, project.input.objects)
  const name = controllerName(controller)
  const component = usings.name(controller.component.name)
  const methods = controller.methods.map((method) => methodText(controller, method, project, usings))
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
    ...[...inputs.values()].map((input) => entityHelperText(input, usings)),
    ...[...responses.values()].map((response) => responseHelperText(response, usings)),
  ]
  const role = controller.onlyRepository ? `${component}, as there is no service for it,` : component
  const subject = controller.resource ? controller.resource.name : controller.component.name
  const usingLines = usings.lines()
  return `${lines(
    usingLines,
    usingLines.length > 0 && '',
    namespace !== '' && `namespace ${namespace};`,
    namespace !== '' && '',
    summary(
      `Entry point of the operations on ${subject}: takes what the caller gives, calls ${role} and returns its result. It has nothing of HTTP.`,
      '',
    ),
    `public class ${name}`,
    '{',
    `    private readonly ${component} ${fieldName(controller)};`,
    '',
    `    public ${name}(${component} ${parameterName(controller)})`,
    '    {',
    `        ${fieldName(controller)} = ${parameterName(controller)};`,
    '    }',
    methods,
    helpers,
    '}',
  )}\n`
}
