/**
 * The Python controller of a plan: a class that receives its service (or repository) in `__init__`, with
 * one method per planned method. Each one passes the call on, awaiting it when the CRUD is asynchronous,
 * and only converts what the plan says: a request into the entity, a `None` into `NotFoundError`, an
 * entity into its response.
 */
import { words } from '../../analysis/words.ts'
import type { FieldDecl, TypeDecl, TypeRef } from '../../code/declarations.ts'
import { lines, LINE_WIDTH, wrap, type Lines } from '../text.ts'
import { pascal, type ControllerPlan, type InputConversion, type MethodPlan, type ResponseObject } from '../plan.ts'
import { article, describeMethod, todoText } from '../texts.ts'
import type { GeneratorInput } from '../types.ts'
import type { Conversion } from '../../objects/conversions.ts'
import { PythonImports } from './modules.ts'

const simple = (name: string) => name.split('.').pop()!

/** snake_case of some words. */
export const snake = (list: string[]) => list.join('_')

/** What the controllers of a project share: their modules, and how they raise `notFound`. */
export interface PythonProject {
  input: GeneratorInput
  /** The module of each controller, and of what the generated code declares */
  moduleOf: (controller: ControllerPlan) => string
  /** Modules of names that are not in the CRUD: the responses, the error, the outside objects */
  extra: Record<string, string>
  notFound: { name: string; create: (resource: string, key: string) => string }
}

export const controllerName = (controller: ControllerPlan) => pascal(controller.name)

/** The attribute that holds the component: `_product_service`. */
export const dependencyName = (controller: ControllerPlan) => `_${snake(controller.dependency)}`

/** The parameter of `__init__` that receives it: `product_service`. */
export const dependencyParameter = (controller: ControllerPlan) => snake(controller.dependency)

export const methodName = (method: MethodPlan) => snake(method.name)

/** A docstring: on one line when it fits, else wrapped. */
export function docstring(text: string, indent: string): string[] {
  const single = `${indent}"""${text}"""`
  if (single.length <= LINE_WIDTH) return [single]
  return [
    `${indent}"""${wrap(text, LINE_WIDTH - indent.length - 3)[0]}`,
    ...wrap(text, LINE_WIDTH - indent.length - 3)
      .slice(1)
      .map((line) => indent + line),
    `${indent}"""`,
  ]
}

/** An annotation as written in the CRUD, with what it needs imported. */
function annotation(type: TypeRef | null, text: string, imports: PythonImports, scope?: string): string {
  imports.type(type, scope)
  return text
}

/** The type of an entity's field as the response declares it: `Mapped[int]` gives `int`. */
export function valueType(field: FieldDecl, imports: PythonImports, scope?: string): string {
  let type = field.type
  let text = field.typeText
  if (type && simple(type.name) === 'Mapped' && type.args[0]) {
    text = text.replace(/^[\w.]*Mapped\[/, '').replace(/\]$/, '')
    type = type.args[0]
  }
  if (!type || text === '') {
    imports.from('typing', 'Any')
    return 'Any'
  }
  imports.type(type, scope)
  return text
}

/** Whether a field of an object can be read from outside: not `_private`. */
const readable = (field: FieldDecl) => !field.name.startsWith('_')

/** The call of a conversion of Mapper's code on a value: `map_user_dto_to_user(request)`. */
function mapperCall(conversion: Conversion, value: string, imports: PythonImports): string {
  const { call } = conversion
  if (call.kind === 'function') return `${imports.name(call.name)}(${value})`
  return `${imports.name(call.owner)}.${call.name}(${value})`
}

/** The expression that turns an entity into its response: `ProductResponse.from_entity(product)`. */
function convert(response: ResponseObject, value: string, imports: PythonImports): string {
  if (response.mapper) return mapperCall(response.mapper, value, imports)
  return response.generated ? `${response.name}.from_entity(${value})` : `_to_${snake(words(response.name))}(${value})`
}

/** Whether a page type of the CRUD is a dataclass with its rows in `items`, which `replace` can change. */
function pageItems(type: TypeRef, project: PythonProject): boolean {
  const declared = project.input.surface.types.find((candidate) => candidate.name === simple(type.name))
  return (
    !!declared &&
    declared.annotations.some((annotation) => simple(annotation.name) === 'dataclass') &&
    declared.fields.some((field) => field.name === 'items')
  )
}

/** The statements and the return annotation of one method. */
function body(
  controller: ControllerPlan,
  method: MethodPlan,
  project: PythonProject,
  imports: PythonImports,
): { returns: string | null; lines: string[] } {
  const { call, result, input, output } = method
  const args = call.parameters.map((parameter, index) => {
    if (input && index === input.parameter)
      return input.mapper ? mapperCall(input.mapper, 'request', imports) : `_to_${snake(words(input.entity.name))}(request)`
    return parameter.variadic ? `*${parameter.name}` : parameter.name
  })
  const awaited = call.async ? 'await ' : ''
  const invocation = `${awaited}self.${dependencyName(controller)}.${call.name}(${args.join(', ')})`
  const scope = imports.moduleOf(controller.component.name)
  const declared = call.returns ? annotation(call.returns, call.returnsText, imports, scope) : null
  if (result.shape === 'none') return { returns: declared ?? 'None', lines: [invocation] }
  const response = output.kind === 'object' ? output.object : null
  if (response && !response.generated) imports.name(response.name)
  if (response?.generated) imports.from(project.extra[response.name], response.name)
  if (method.notFound) {
    imports.name(project.notFound.name)
    const names = call.parameters.map((parameter) => parameter.name)
    const key = names.length === 1 ? names[0] : `(${names.join(', ')})`
    const item = result.item
      ? annotation(result.item, call.returnsText.replace(/\s*\|\s*None$/, '').replace(/^Optional\[(.*)\]$/, '$1'), imports, scope)
      : null
    return {
      returns: response ? response.name : item,
      lines: [
        'found = ' + invocation,
        'if found is None:',
        `    raise ${project.notFound.create(controller.resource?.name ?? controller.component.name, key)}`,
        `return ${response ? convert(response, 'found', imports) : 'found'}`,
      ],
    }
  }
  if (!response || !call.returns) return { returns: declared, lines: [`return ${invocation}`] }
  switch (result.shape) {
    case 'one':
      return { returns: response.name, lines: [`return ${convert(response, invocation, imports)}`] }
    case 'optional':
      return {
        returns: `${response.name} | None`,
        lines: [`found = ${invocation}`, `return None if found is None else ${convert(response, 'found', imports)}`],
      }
    case 'many':
      return { returns: `list[${response.name}]`, lines: [`return [${convert(response, 'item', imports)} for item in ${invocation}]`] }
    case 'page':
      if (pageItems(call.returns, project)) {
        imports.from('dataclasses', 'replace')
        return {
          returns: `${simple(call.returns.name)}[${response.name}]`,
          lines: [`page = ${invocation}`, `return replace(page, items=[${convert(response, 'item', imports)} for item in page.items])`],
        }
      }
      return {
        returns: declared,
        lines: [
          `# TODO: the rows are returned as entities: ${simple(call.returns.name)} cannot be rebuilt with ${response.name}.`,
          `return ${invocation}`,
        ],
      }
  }
}

/** One method of the controller. */
function methodText(controller: ControllerPlan, method: MethodPlan, project: PythonProject, imports: PythonImports): Lines {
  const parameters = method.call.parameters.map((parameter, index) => {
    if (method.input && index === method.input.parameter) return `request: ${imports.name(method.input.object.name)}`
    const type = parameter.type
      ? `: ${annotation(parameter.type, parameter.typeText, imports, imports.moduleOf(controller.component.name))}`
      : ''
    const value = parameter.default !== undefined ? (type ? ` = ${parameter.default}` : `=${parameter.default}`) : ''
    return `${parameter.variadic ? '*' : ''}${parameter.name}${type}${value}`
  })
  const { returns, lines: statements } = body(controller, method, project, imports)
  const todos = method.todos
    .filter((todo) => todo.code === 'pending' || todo.code === 'noService')
    .map((todo) => `# ${todoText(todo, method)}`)
  const signature = `    ${method.call.async ? 'async ' : ''}def ${methodName(method)}(${['self', ...parameters].join(', ')})${returns ? ` -> ${returns}` : ''}:`
  return [
    '',
    signature,
    ...docstring(
      `${describeMethod(controller, method, project.notFound.name)} Calls ${controller.component.name}.${method.call.name}.`,
      '        ',
    ),
    ...todos.map((todo) => `        ${todo}`),
    ...statements.map((statement) => `        ${statement}`),
  ]
}

/**
 * The keyword arguments that build an object from values, with a `TODO` for each field without one.
 *
 * @param missing What a field without a value gets: left out, so an entity keeps its default, or `None`,
 *   as a response must be built with every field.
 */
export function keywordArguments(
  fields: { name: string; value: string | null; todo: string }[],
  missing: 'omit' | 'none',
): { args: string[]; todos: string[] } {
  return {
    args: fields.filter((field) => field.value !== null || missing === 'none').map((field) => `${field.name}=${field.value ?? 'None'}`),
    todos: fields.filter((field) => field.value === null).map((field) => `# ${field.todo}`),
  }
}

/** `return Type(a=..., b=...)`, one argument per line when they do not fit in one. */
export function construction(type: string, args: string[], indent: string): string[] {
  const line = `${indent}return ${type}(${args.join(', ')})`
  if (line.length <= LINE_WIDTH || args.length < 2) return [line]
  return [`${indent}return ${type}(`, ...args.map((arg) => `${indent}    ${arg},`), `${indent})`]
}

/** The function that builds the entity from a request. */
function entityHelperText(input: InputConversion, imports: PythonImports): Lines {
  imports.name(input.entity.name)
  imports.name(input.object.name)
  const { args, todos } = keywordArguments(
    input.fields.map((pair) => {
      const source = pair.field === null ? null : input.object.fields.find((field) => field.name === pair.field)!
      const value = source && readable(source) ? `request.${source.name}` : null
      return { name: pair.entity, value, todo: `TODO: ${pair.entity} gets no value: ${input.object.name} has no field for it.` }
    }),
    'omit',
  )
  return [
    '',
    '',
    `def _to_${snake(words(input.entity.name))}(request: ${input.object.name}) -> ${input.entity.name}:`,
    ...docstring(`The ${input.entity.name} ${article(input.object.name)} describes.`, '    '),
    ...todos.map((todo) => `    ${todo}`),
    ...construction(input.entity.name, args, '    '),
  ]
}

/** The function that builds a response object the user gave from the entity. */
function responseHelperText(response: ResponseObject, imports: PythonImports): Lines {
  imports.name(response.entity.name)
  const variable = snake(words(response.entity.name))
  const { args, todos } = responseArguments(response, variable)
  return [
    '',
    '',
    `def _to_${snake(words(response.name))}(${variable}: ${response.entity.name}) -> ${response.name}:`,
    ...docstring(`The ${response.name} of ${article(response.entity.name)}.`, '    '),
    ...todos.map((todo) => `    ${todo}`),
    ...construction(response.name, args, '    '),
  ]
}

/** The keyword arguments of a response read from the entity in `variable`. */
export function responseArguments(response: ResponseObject, variable: string): { args: string[]; todos: string[] } {
  return keywordArguments(
    response.fields.map((pair) => {
      const source = pair.entity === null ? null : (response.entity.fields.find((field) => field.name === pair.entity) as FieldDecl)
      const value = source && readable(source) ? `${variable}.${source.name}` : null
      return { name: pair.field, value, todo: `TODO: ${pair.field} gets no value: ${response.entity.name} has no field for it.` }
    }),
    'none',
  )
}

/** The source of a controller module. */
export function controllerFile(controller: ControllerPlan, project: PythonProject): string {
  const module = project.moduleOf(controller)
  const imports = new PythonImports(module, project.input.surface, project.extra)
  const name = controllerName(controller)
  const component = imports.name(controller.component.name)
  const methods = controller.methods.map((method) => methodText(controller, method, project, imports))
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
    ...[...inputs.values()].map((input) => entityHelperText(input, imports)),
    ...[...responses.values()].map((response) => responseHelperText(response, imports)),
  ]
  const role = controller.onlyRepository ? `${component}, as there is no service for it,` : component
  const subject = controller.resource ? controller.resource.name : controller.component.name
  const importLines = imports.lines()
  return `${lines(
    `"""Controller of ${subject}: the entry point of its operations."""`,
    '',
    // A method named `list` would hide the builtin in the annotations after it: they are not evaluated
    'from __future__ import annotations',
    '',
    importLines,
    importLines.length > 0 && '',
    '',
    `class ${name}:`,
    docstring(
      `Takes what the caller gives, calls ${role} and returns its result. It has nothing of HTTP: the endpoints go on top of it.`,
      '    ',
    ),
    '',
    `    def __init__(self, ${dependencyParameter(controller)}: ${component}) -> None:`,
    `        self.${dependencyName(controller)} = ${dependencyParameter(controller)}`,
    methods,
    helpers,
  )}\n`
}

/** Fields of a type that a response or a test builds it with, without the private ones. */
export const publicFields = (type: TypeDecl) => type.fields.filter((field) => !field.static && readable(field))
