/**
 * The Java controller of a plan: a class that receives its service (or repository) through the constructor,
 * with one public method per planned method. Each one passes the call on and only converts what the plan
 * says: a request into the entity, an absence into the `notFound` error, an entity into its response.
 */
import { camel } from '../../analysis/words.ts'
import type { FieldDecl, TypeDecl, TypeRef } from '../../code/declarations.ts'
import { lines, LINE_WIDTH, wrap, type Lines } from '../text.ts'
import { pascal, type ControllerPlan, type InputConversion, type MethodPlan, type ResponseObject } from '../plan.ts'
import { article, describeMethod, todoText } from '../texts.ts'
import type { GeneratorInput } from '../types.ts'
import type { Conversion } from '../../objects/conversions.ts'
import { buildObject, readField, returnObject, sameType } from './access.ts'
import { JavaImports } from './types.ts'

const simple = (name: string) => name.split('.').pop()!

/** What the controllers of a project share: their package, and how they raise `notFound`. */
export interface JavaProject {
  input: GeneratorInput
  packageOf: (controller: ControllerPlan) => string
  /** The error a controller raises when the CRUD finds nothing, and how it is built */
  notFound: { name: string; module: string; create: (resource: string, key: string) => string }
}

/** A documentation comment: on one line when it fits, else wrapped. */
export function javadoc(text: string, indent: string): string[] {
  const single = `${indent}/** ${text} */`
  if (single.length <= LINE_WIDTH) return [single]
  return [`${indent}/**`, ...wrap(text, LINE_WIDTH - indent.length - 3).map((line) => `${indent} * ${line}`), `${indent} */`]
}

/** The name of the class of a controller: `ProductController`. */
export const controllerName = (controller: ControllerPlan) => pascal(controller.name)

/** The field that holds the component: `productService`. */
export const dependencyName = (controller: ControllerPlan) => camel(controller.dependency)

/** The controller method's name: `create`, `listByCategoryId`. */
export const methodName = (method: MethodPlan) => camel(method.name)

/** The name of the static helper that builds the entity from a request: `toProduct`. */
const entityHelper = (input: InputConversion) => `to${input.entity.name}`

/** The name of the helper that builds a response object the user gave: `toProductResponse`. */
const responseHelper = (response: ResponseObject) => `to${response.name}`

/** A reference to the function that turns an entity into its response: `ProductResponse::from`. */
function responseReference(controller: ControllerPlan, response: ResponseObject, imports: JavaImports): string {
  if (response.mapper) return mapperReference(response.mapper, imports)
  return response.generated ? `${response.name}::from` : `${controllerName(controller)}::${responseHelper(response)}`
}

/** The call of a conversion of Mapper's code on a value: `UserDtoMapper.toUser(request)`. */
function mapperCall(conversion: Conversion, value: string, imports: JavaImports): string {
  const { call } = conversion
  if (call.kind === 'mapstruct')
    return `${imports.qualified('org.mapstruct.factory.Mappers')}.getMapper(${imports.name(call.owner)}.class).${call.name}(${value})`
  return `${call.kind === 'static' ? `${imports.name(call.owner)}.` : ''}${call.name}(${value})`
}

/** A reference to a conversion of Mapper's code, to map many values: `UserDtoMapper::toUser`. */
function mapperReference(conversion: Conversion, imports: JavaImports): string {
  const { call } = conversion
  if (call.kind === 'mapstruct')
    return `${imports.qualified('org.mapstruct.factory.Mappers')}.getMapper(${imports.name(call.owner)}.class)::${call.name}`
  return `${call.kind === 'static' ? imports.name(call.owner) : 'this'}::${call.name}`
}

/** The type of the parameter the controller takes in place of the CRUD's one. */
const requestType = (input: InputConversion): TypeRef => ({ name: input.object.name, args: [] })

/** A type with its item replaced by another: `Page<Product>` to `Page<ProductResponse>`. */
function withItem(type: TypeRef, item: string): TypeRef {
  return { name: type.name, args: type.args.length > 0 ? [...type.args.slice(0, -1), { name: item, args: [] }] : [] }
}

/** How a list of entities becomes a list of responses, by the kind of collection the CRUD returns. */
function mapMany(type: TypeRef, call: string, reference: string, imports: JavaImports): string {
  const name = simple(type.name)
  if (type.name === '[]') return `${imports.name('Arrays')}.stream(${call}).map(${reference}).toList()`
  if (name === 'Stream') return `${call}.map(${reference}).toList()`
  if (name === 'Iterable') return `${imports.name('StreamSupport')}.stream(${call}.spliterator(), false).map(${reference}).toList()`
  return `${call}.stream().map(${reference}).toList()`
}

/** Whether a page type can turn its rows into something else: Spring Data's, or one the CRUD gives a `map`. */
function pageMaps(type: TypeRef, project: JavaProject): boolean {
  const name = simple(type.name)
  if (name === 'Page' || name === 'Slice') {
    const declared = project.input.surface.types.find((candidate) => candidate.name === name)
    return !declared || declared.methods.some((method) => method.name === 'map')
  }
  return project.input.surface.types.some(
    (candidate) => candidate.name === name && candidate.methods.some((method) => method.name === 'map'),
  )
}

/** The body and the return type of one method. */
function body(
  controller: ControllerPlan,
  method: MethodPlan,
  project: JavaProject,
  imports: JavaImports,
): { returns: string; lines: string[] } {
  const { call, result, input, output } = method
  const args = call.parameters.map((parameter, index) =>
    input && index === input.parameter
      ? input.mapper
        ? mapperCall(input.mapper, 'request', imports)
        : `${entityHelper(input)}(request)`
      : parameter.name,
  )
  const invocation = `${dependencyName(controller)}.${call.name}(${args.join(', ')})`
  const declared = call.returns ? imports.type(call.returns) : 'void'
  if (result.shape === 'none' || !call.returns) return { returns: declared, lines: [`${invocation};`] }
  const response = output.kind === 'object' ? output.object : null
  if (response && !response.generated) imports.name(response.name)
  const notFound = () => {
    // A key of several fields (`findByProductIdAndTagId`) is given as the list of its values
    const names = call.parameters.map((parameter) => parameter.name)
    const key = names.length === 0 ? 'null' : names.length === 1 ? names[0] : `${imports.name('List')}.of(${names.join(', ')})`
    return `() -> ${project.notFound.create(controller.resource?.name ?? controller.component.name, key)}`
  }
  if (method.notFound) {
    imports.name(project.notFound.name)
    const item = result.item ? imports.type(result.item) : 'Object'
    if (!response) return { returns: item, lines: [`return ${invocation}.orElseThrow(${notFound()});`] }
    return {
      returns: response.name,
      lines: [`return ${invocation}.map(${responseReference(controller, response, imports)}).orElseThrow(${notFound()});`],
    }
  }
  if (!response) return { returns: declared, lines: [`return ${invocation};`] }
  const reference = responseReference(controller, response, imports)
  switch (result.shape) {
    case 'one':
      return {
        returns: response.name,
        lines: [
          `return ${response.mapper ? mapperCall(response.mapper, invocation, imports) : `${response.generated ? `${response.name}.from` : responseHelper(response)}(${invocation})`};`,
        ],
      }
    case 'optional':
      return { returns: `${imports.name('Optional')}<${response.name}>`, lines: [`return ${invocation}.map(${reference});`] }
    case 'many':
      return {
        returns: `${imports.name('List')}<${response.name}>`,
        lines: [`return ${mapMany(call.returns, invocation, reference, imports)};`],
      }
    case 'page':
      if (pageMaps(call.returns, project))
        return { returns: imports.type(withItem(call.returns, response.name)), lines: [`return ${invocation}.map(${reference});`] }
      return {
        returns: declared,
        lines: [
          `// TODO: the rows are returned as entities: ${simple(call.returns.name)} has no map to turn them into ${response.name}.`,
          `return ${invocation};`,
        ],
      }
  }
}

/** One public method of the controller. */
function methodText(controller: ControllerPlan, method: MethodPlan, project: JavaProject, imports: JavaImports): Lines {
  const parameters = method.call.parameters.map((parameter, index) => {
    if (method.input && index === method.input.parameter) return `${imports.type(requestType(method.input))} request`
    const type = parameter.type ? imports.type(parameter.type) : parameter.typeText
    return parameter.variadic ? `${type.replace(/\[\]$/, '')}... ${parameter.name}` : `${type} ${parameter.name}`
  })
  const { returns, lines: statements } = body(controller, method, project, imports)
  const todos = method.todos
    .filter((todo) => todo.code === 'pending' || todo.code === 'noService')
    .map((todo) => `// ${todoText(todo, method)}`)
  const component = controller.component.name
  return [
    '',
    ...javadoc(`${describeMethod(controller, method, project.notFound.name)} Calls ${component}.${method.call.name}.`, '    '),
    `    public ${returns} ${methodName(method)}(${parameters.join(', ')}) {`,
    ...todos.map((todo) => `        ${todo}`),
    ...statements.flatMap((statement) => fit(statement, '        ')),
    '    }',
  ]
}

/**
 * A statement on one line when it fits, else with each call of its chain on a line of its own:
 * `return products.findById(id)` / `.map(ProductResponse::from)` / `.orElseThrow(...)`.
 */
export function fit(statement: string, indent: string): string[] {
  if (indent.length + statement.length <= LINE_WIDTH) return [indent + statement]
  const parts: string[] = []
  let depth = 0
  let closed = false
  let start = 0
  let quote: string | null = null
  for (let index = 0; index < statement.length; index++) {
    const char = statement[index]
    if (quote) {
      if (char === quote && statement[index - 1] !== '\\') quote = null
      continue
    }
    if (char === '"' || char === "'") quote = char
    else if (char === '(') depth++
    else if (char === ')') {
      depth--
      if (depth === 0) closed = true
    } else if (char === '.' && depth === 0 && closed) {
      parts.push(statement.slice(start, index))
      start = index
    }
  }
  parts.push(statement.slice(start))
  if (parts.length === 1) return [indent + statement]
  return [indent + parts[0], ...parts.slice(1).map((part) => `${indent}        ${part}`)]
}

/** The private helper that builds the entity from a request. */
function entityHelperText(input: InputConversion, imports: JavaImports): Lines {
  imports.name(input.entity.name)
  imports.name(input.object.name)
  const values = new Map<string, string>()
  const todos: string[] = []
  const variable = camel([input.entity.name[0].toLowerCase() + input.entity.name.slice(1)])
  for (const pair of input.fields) {
    const target = input.entity.fields.find((field) => field.name === pair.entity)!
    if (pair.field === null) {
      todos.push(`// TODO: ${pair.entity} gets no value: ${input.object.name} has no field for it.`)
      continue
    }
    const source = input.object.fields.find((field) => field.name === pair.field)!
    const read = readField(input.object, 'request', source)
    if (!read) todos.push(`// TODO: ${pair.entity} gets no value: ${pair.field} of ${input.object.name} cannot be read.`)
    else if (!sameType(source, target))
      todos.push(`// TODO: ${pair.entity} gets no value: it is a ${target.typeText} and ${pair.field} a ${source.typeText}.`)
    else values.set(pair.entity, read)
  }
  const built = buildObject(input.entity, variable, values)
  for (const field of built.unset) todos.push(`// TODO: ${field} cannot be set: ${input.entity.name} has no setter for it.`)
  return [
    '',
    `    /** The ${input.entity.name} ${article(input.object.name)} describes. */`,
    `    private static ${input.entity.name} ${entityHelper(input)}(${input.object.name} request) {`,
    ...todos.map((todo) => `        ${todo}`),
    ...returnObject(input.entity, variable, built).map((line) => `        ${line}`),
    '    }',
  ]
}

/** The expressions that read each field of a response from the entity, with the `TODO`s of those it cannot. */
export function responseValues(
  response: ResponseObject,
  fields: FieldDecl[],
  variable: string,
): { values: Map<string, string>; todos: string[] } {
  const values = new Map<string, string>()
  const todos: string[] = []
  for (const pair of response.fields) {
    const target = fields.find((field) => field.name === pair.field)
    if (!target) continue
    if (pair.entity === null) {
      todos.push(`// TODO: ${pair.field} gets no value: ${response.entity.name} has no field for it.`)
      continue
    }
    const source = response.entity.fields.find((field) => field.name === pair.entity)!
    const read = readField(response.entity, variable, source)
    if (!read) todos.push(`// TODO: ${pair.field} gets no value: ${pair.entity} of ${response.entity.name} cannot be read.`)
    else if (!sameType(source, target))
      todos.push(`// TODO: ${pair.field} gets no value: it is a ${target.typeText} and ${pair.entity} a ${source.typeText}.`)
    else values.set(pair.field, read)
  }
  return { values, todos }
}

/** The private helper that builds a response object the user gave from the entity. */
function responseHelperText(response: ResponseObject, imports: JavaImports): Lines {
  const declaration = response.declaration as TypeDecl
  imports.name(response.entity.name)
  const variable = response.entity.name[0].toLowerCase() + response.entity.name.slice(1)
  const { values, todos } = responseValues(response, declaration.fields, variable)
  const built = buildObject(declaration, 'response', values)
  for (const field of built.unset) todos.push(`// TODO: ${field} cannot be set: ${response.name} has no setter for it.`)
  return [
    '',
    `    /** The ${response.name} of ${article(response.entity.name)}. */`,
    `    private static ${response.name} ${responseHelper(response)}(${response.entity.name} ${variable}) {`,
    ...todos.map((todo) => `        ${todo}`),
    ...returnObject(declaration, 'response', built).map((line) => `        ${line}`),
    '    }',
  ]
}

/** The source of a controller class. */
export function controllerFile(controller: ControllerPlan, project: JavaProject): string {
  const packageName = project.packageOf(controller)
  const imports = new JavaImports(packageName, project.input.surface, project.input.objects)
  const name = controllerName(controller)
  const dependency = dependencyName(controller)
  const component = imports.name(controller.component.name)
  const container = project.input.settings.container
  const methods = controller.methods.map((method) => methodText(controller, method, project, imports))
  // Helpers once per class, after the public methods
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
  if (container === 'spring') imports.qualified('org.springframework.stereotype.Component')
  if (container === 'cdi') {
    imports.qualified('jakarta.enterprise.context.ApplicationScoped')
    imports.qualified('jakarta.inject.Inject')
  }
  const role = controller.onlyRepository ? `${component}, as there is no service for it` : component
  const header = [
    packageName !== '' && `package ${packageName};`,
    packageName !== '' && '',
    ...imports.lines(),
    imports.lines().length > 0 && '',
    ...javadoc(
      `Entry point of the operations on ${controller.resource ? controller.resource.name : controller.component.name}: takes what the caller gives, calls ${role} and returns its result. It has nothing of HTTP: the endpoints go on top of it.`,
      '',
    ),
    container === 'spring' && '@Component',
    container === 'cdi' && '@ApplicationScoped',
    `public class ${name} {`,
    `    private final ${component} ${dependency};`,
    '',
    container === 'cdi' && '    @Inject',
    `    public ${name}(${component} ${dependency}) {`,
    `        this.${dependency} = ${dependency};`,
    '    }',
  ]
  return `${lines(header, methods, helpers, '}')}\n`
}
