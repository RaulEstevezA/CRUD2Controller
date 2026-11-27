/**
 * The TypeScript controller of a plan: a class that receives its service (or repository) as a constructor
 * parameter property, with one method per planned method. Each one passes the call on, awaiting it when the
 * CRUD is asynchronous, and only converts what the plan says: a request into the entity, a missing value
 * into `NotFoundError`, an entity into its response.
 */
import { camel, words } from '../../analysis/words.ts'
import type { FieldDecl, TypeDecl, TypeRef } from '../../code/declarations.ts'
import { lines, LINE_WIDTH, wrap, type Lines } from '../text.ts'
import { pascal, type ControllerPlan, type InputConversion, type MethodPlan, type ResponseObject } from '../plan.ts'
import { article, describeMethod, todoText } from '../texts.ts'
import type { GeneratorInput } from '../types.ts'
import type { Conversion } from '../../objects/conversions.ts'
import { TypeScriptImports } from './modules.ts'

const simple = (name: string) => name.split('.').pop()!

/** What the controllers of a project share: their files, and how they raise `notFound`. */
export interface TypeScriptProject {
  input: GeneratorInput
  fileOf: (controller: ControllerPlan) => string
  /** Files of the names that are not in the CRUD: the responses, the error, the outside objects */
  extra: Record<string, string>
  notFound: { name: string; create: (resource: string, key: string) => string }
}

export const controllerName = (controller: ControllerPlan) => pascal(controller.name)
export const dependencyName = (controller: ControllerPlan) => camel(controller.dependency)
export const methodName = (method: MethodPlan) => camel(method.name)

/** The function that turns an entity into its generated response: `toProductResponse`. */
export const responseFunction = (response: ResponseObject) => `to${response.name}`

/** A conversion of Mapper's code as a function to call: `mapUserDtoToUser`, `UserDtoMapper.toUser`. */
function mapperReference(conversion: Conversion, imports: TypeScriptImports): string {
  const { call } = conversion
  if (call.kind === 'function') return imports.value(call.name)
  return `${imports.value(call.owner)}.${call.name}`
}

/** A documentation comment: on one line when it fits, else wrapped. */
export function jsdoc(text: string, indent: string): string[] {
  const single = `${indent}/** ${text} */`
  if (single.length <= LINE_WIDTH) return [single]
  return [`${indent}/**`, ...wrap(text, LINE_WIDTH - indent.length - 3).map((line) => `${indent} * ${line}`), `${indent} */`]
}

/** The values that may stand for "nothing found" in a type: `null`, `undefined`, or both. */
export const absent = (text: string) => (/\bundefined\b/.test(text) && !/\bnull\b/.test(text) ? 'undefined' : 'null')

/** Whether a field can be read from outside its class. */
const readable = (field: FieldDecl) => field.public !== false && !field.static

/** A type of the CRUD as a value: a class can be built with `new`, an interface or a type cannot. */
const isClass = (type: TypeDecl) => type.kind === 'class'

/** The object literal of some values, with a `TODO` for each field without one. */
function literal(pairs: { name: string; value: string | null; todo: string }[]): { text: string; todos: string[]; complete: boolean } {
  const given = pairs.filter((pair) => pair.value !== null)
  const text = `{ ${given.map((pair) => (pair.value === pair.name ? pair.name : `${pair.name}: ${pair.value}`)).join(', ')} }`
  return {
    text: given.length === 0 ? '{}' : text,
    todos: pairs.filter((pair) => pair.value === null).map((pair) => `// ${pair.todo}`),
    complete: given.length === pairs.length,
  }
}

/** The expression that builds an object of a type from a literal: `Object.assign(new Product(), {...})` for a class. */
function build(type: TypeDecl, value: { text: string; complete: boolean }): string {
  const constructor = type.methods.find((method) => method.constructor)
  const needsArgs = !!constructor && constructor.parameters.some((parameter) => !parameter.optional && parameter.default === undefined)
  if (isClass(type) && !needsArgs) return `Object.assign(new ${type.name}(), ${value.text})`
  // An interface, or a class whose constructor takes values: the literal stands for it; a missing field is a TODO
  return value.complete && !isClass(type) ? value.text : `${value.text} as ${type.name}`
}

/** The statements that turn a request into the entity. */
function entityHelperText(input: InputConversion, imports: TypeScriptImports): Lines {
  imports.typeName(input.object.name)
  if (isClass(input.entity)) imports.value(input.entity.name)
  else imports.typeName(input.entity.name)
  const value = literal(
    input.fields.map((pair) => {
      const source = pair.field === null ? null : input.object.fields.find((field) => field.name === pair.field)!
      return {
        name: pair.entity,
        value: source && readable(source) ? `request.${source.name}` : null,
        todo: `TODO: ${pair.entity} gets no value: ${input.object.name} has no field for it.`,
      }
    }),
  )
  return [
    '',
    ...jsdoc(`The ${input.entity.name} ${article(input.object.name)} describes.`, ''),
    `function to${input.entity.name}(request: ${input.object.name}): ${input.entity.name} {`,
    ...value.todos.map((todo) => `  ${todo}`),
    `  return ${build(input.entity, value)}`,
    '}',
  ]
}

/** The literal of a response read from the entity in `variable`, with its `TODO`s. */
export function responseLiteral(response: ResponseObject, variable: string): { text: string; todos: string[]; complete: boolean } {
  return literal(
    response.fields.map((pair) => {
      const source = pair.entity === null ? null : response.entity.fields.find((field) => field.name === pair.entity)!
      return {
        name: pair.field,
        value: source && readable(source) ? `${variable}.${source.name}` : null,
        todo: `TODO: ${pair.field} gets no value: ${response.entity.name} has no field for it.`,
      }
    }),
  )
}

/** The function that builds a response object the user gave from the entity. */
function responseHelperText(response: ResponseObject, imports: TypeScriptImports): Lines {
  const declaration = response.declaration as TypeDecl
  imports.typeName(response.entity.name)
  if (isClass(declaration)) imports.value(response.name)
  else imports.typeName(response.name)
  const variable = camel(words(response.entity.name))
  const value = responseLiteral(response, variable)
  return [
    '',
    ...jsdoc(`The ${response.name} of ${article(response.entity.name)}.`, ''),
    `function ${responseFunction(response)}(${variable}: ${response.entity.name}): ${response.name} {`,
    ...value.todos.map((todo) => `  ${todo}`),
    `  return ${build(declaration, value)}`,
    '}',
  ]
}

/** Whether a page type of the CRUD keeps its rows in `items`, so the controller can return the same page of responses. */
function pageItems(type: TypeRef, project: TypeScriptProject): boolean {
  const declared = project.input.surface.types.find((candidate) => candidate.name === simple(type.name))
  return !!declared && declared.fields.some((field) => field.name === 'items')
}

/** A type with its item replaced by another: `Page<Product>` to `Page<ProductResponse>`. */
const withItem = (type: TypeRef, item: string) => `${type.name}<${item}>`

/** The statements and the return type of one method. */
function body(
  controller: ControllerPlan,
  method: MethodPlan,
  project: TypeScriptProject,
  imports: TypeScriptImports,
): { returns: string | null; lines: string[] } {
  const { call, result, input, output } = method
  const args = call.parameters.map((parameter, index) => {
    if (input && index === input.parameter)
      return `${input.mapper ? mapperReference(input.mapper, imports) : `to${input.entity.name}`}(request)`
    return parameter.variadic ? `...${parameter.name}` : parameter.name
  })
  const awaited = call.async ? 'await ' : ''
  const invocation = `${awaited}this.${dependencyName(controller)}.${call.name}(${args.join(', ')})`
  imports.type(call.returns)
  const declared = call.returns ? call.returnsText : null
  const wrapped = (type: string) => (call.async ? `Promise<${type}>` : type)
  if (result.shape === 'none') return { returns: declared, lines: [invocation] }
  const response = output.kind === 'object' ? output.object : null
  // The function that turns an entity into its response: a conversion of Mapper's code, or the one written
  const converter = response ? (response.mapper ? mapperReference(response.mapper, imports) : responseFunction(response)) : ''
  const convert = (value: string) => `${converter}(${value})`
  if (response?.generated && !response.mapper) imports.value(responseFunction(response))
  // The type of the response is written in the signature, whoever builds it
  if (response) imports.typeName(response.name)
  if (method.notFound) {
    imports.value(project.notFound.name)
    const names = call.parameters.map((parameter) => parameter.name)
    const key = names.length === 1 ? names[0] : `[${names.join(', ')}]`
    const item = result.item ? (imports.type(result.item), itemText(call.returnsText)) : 'unknown'
    return {
      returns: wrapped(response ? response.name : item),
      lines: [
        `const found = ${invocation}`,
        `if (found === null || found === undefined) throw ${project.notFound.create(controller.resource?.name ?? controller.component.name, key)}`,
        `return ${response ? convert('found') : 'found'}`,
      ],
    }
  }
  if (!response || !call.returns) return { returns: declared, lines: [`return ${invocation}`] }
  switch (result.shape) {
    case 'one':
      return { returns: wrapped(response.name), lines: [`return ${convert(invocation)}`] }
    case 'optional':
      return {
        returns: wrapped(`${response.name} | null`),
        lines: [`const found = ${invocation}`, `return found === null || found === undefined ? null : ${convert('found')}`],
      }
    case 'many':
      return { returns: wrapped(`${response.name}[]`), lines: [`return (${invocation}).map(${converter})`] }
    case 'page': {
      const pageType = call.async ? call.returns.args[0] : call.returns
      if (pageType && pageItems(pageType, project)) {
        return {
          returns: wrapped(withItem(pageType, response.name)),
          lines: [`const page = ${invocation}`, `return { ...page, items: page.items.map(${converter}) }`],
        }
      }
      return {
        returns: declared,
        lines: [
          `// TODO: the rows are returned as entities: ${simple(call.returns.name)} has no items to turn into ${response.name}.`,
          `return ${invocation}`,
        ],
      }
    }
  }
}

/** The type of the value inside a promise and without its absence: `Promise<Product | null>` gives `Product`. */
function itemText(text: string): string {
  return text
    .replace(/^Promise<(.*)>$/, '$1')
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part !== 'null' && part !== 'undefined')
    .join(' | ')
}

/** The source of a controller method. */
function methodText(controller: ControllerPlan, method: MethodPlan, project: TypeScriptProject, imports: TypeScriptImports): Lines {
  const parameters = method.call.parameters.map((parameter, index) => {
    if (method.input && index === method.input.parameter) return `request: ${imports.typeName(method.input.object.name)}`
    imports.type(parameter.type)
    const optional = parameter.optional && parameter.default === undefined ? '?' : ''
    const type = parameter.typeText !== '' ? `: ${parameter.typeText}` : ''
    const value = parameter.default !== undefined ? ` = ${parameter.default}` : ''
    return `${parameter.variadic ? '...' : ''}${parameter.name}${optional}${type}${value}`
  })
  const { returns, lines: statements } = body(controller, method, project, imports)
  const todos = method.todos
    .filter((todo) => todo.code === 'pending' || todo.code === 'noService')
    .map((todo) => `// ${todoText(todo, method)}`)
  return [
    '',
    ...jsdoc(`${describeMethod(controller, method, project.notFound.name)} Calls ${controller.component.name}.${method.call.name}.`, '  '),
    `  ${method.call.async ? 'async ' : ''}${methodName(method)}(${parameters.join(', ')})${returns ? `: ${returns}` : ''} {`,
    ...todos.map((todo) => `    ${todo}`),
    ...statements.map((statement) => `    ${statement}`),
    '  }',
  ]
}

/** The source of a controller file. */
export function controllerFile(controller: ControllerPlan, project: TypeScriptProject): string {
  const imports = new TypeScriptImports(project.fileOf(controller), project.input.surface, project.extra)
  const name = controllerName(controller)
  const nest = project.input.settings.container === 'nestjs'
  // Nest finds what to inject by the class at run time: a class component is imported as a value there.
  // An interface has no class to find: it needs a token, which is the user's to choose
  const injectable = nest && controller.component.declaration.kind === 'class'
  const component = injectable ? imports.value(controller.component.name) : imports.typeName(controller.component.name)
  const token =
    nest && !injectable
      ? `  // TODO: Nest cannot inject the interface ${controller.component.name} by its type: give it a token with @Inject.`
      : null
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
  if (nest) imports.fromPackage('@nestjs/common', 'Injectable')
  const role = controller.onlyRepository ? `${component}, as there is no service for it,` : component
  const subject = controller.resource ? controller.resource.name : controller.component.name
  return `${lines(
    `/** Controller of ${subject}: the entry point of its operations. */`,
    imports.lines(),
    '',
    jsdoc(`Takes what the caller gives, calls ${role} and returns its result. It has nothing of HTTP: the endpoints go on top of it.`, ''),
    nest && '@Injectable()',
    `export class ${name} {`,
    token,
    `  constructor(private readonly ${dependencyName(controller)}: ${component}) {}`,
    methods,
    '}',
    helpers,
  )}\n`
}
