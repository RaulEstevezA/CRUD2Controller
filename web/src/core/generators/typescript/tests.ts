/**
 * The Vitest tests of a TypeScript controller, over a simulated CRUD: an object with one `vi.fn()` per
 * operation the controller calls. Each method passes the call on and returns what the CRUD gives, and a
 * `get` or `find` that finds nothing throws `NotFoundError`.
 */
import type { TypeRef } from '../../code/declarations.ts'
import { lines, type Lines } from '../text.ts'
import type { ControllerPlan, MethodPlan } from '../plan.ts'
import { absent, controllerName, methodName, type TypeScriptProject } from './controller.ts'
import { TypeScriptImports } from './modules.ts'

const simple = (name: string) => name.split('.').pop()!

/** Values of the language's own types. */
const LITERALS: Record<string, string> = { number: '1', string: "'value'", boolean: 'true', bigint: '1n', Date: 'new Date(0)' }

/** A value of a type for a test, written as an expression of that type. */
function sample(type: TypeRef | null, text: string, project: TypeScriptProject, imports: TypeScriptImports, depth = 0): string {
  if (!type) return '{}'
  const name = simple(type.name)
  if (LITERALS[name]) return LITERALS[name]
  if (name === '|') {
    const option = type.args.find((item) => item.name !== 'null' && item.name !== 'undefined') ?? null
    return sample(option, '', project, imports, depth)
  }
  if (name === 'Promise') return sample(type.args[0] ?? null, '', project, imports, depth)
  // An empty array says its type, which strict mode cannot infer
  if (name === '[]' || name === 'Array' || name === 'ReadonlyArray') {
    // Inside a page built for its test, the cast of the page gives it its type
    if (depth > 0) return '[]'
    imports.type(type)
    return `[] as ${text || typeText(type)}`
  }
  if (/^["'`]/.test(type.name)) return type.name
  const declared = project.input.surface.types.find((candidate) => candidate.name === name)
  if (declared?.kind === 'enum' && declared.enumValues.length > 0) {
    // A union of strings is read as an enum: its values are the strings themselves
    return /^["']/.test(declared.enumValues[0]) ? declared.enumValues[0] : `${imports.value(name)}.${declared.enumValues[0]}`
  }
  // A page is built for real: the controller spreads it and maps its rows; anything else only stands for itself
  if (declared && declared.fields.some((field) => field.name === 'items') && depth < 2) {
    const fields = declared.fields.filter((field) => !field.static && !field.optional)
    imports.type(type)
    return `{ ${fields.map((field) => `${field.name}: ${sample(field.type, field.typeText, project, imports, depth + 1)}`).join(', ')} } as unknown as ${text || typeText(type)}`
  }
  imports.type(type)
  return `{} as unknown as ${text || typeText(type)}`
}

/** A type as written, from its reference. */
function typeText(type: TypeRef): string {
  if (type.name === '[]') return `${typeText(type.args[0])}[]`
  if (type.name === '|' || type.name === '&') return type.args.map(typeText).join(` ${type.name} `)
  return type.args.length > 0 ? `${type.name}<${type.args.map(typeText).join(', ')}>` : type.name
}

/** The tests of one method. */
function methodTests(method: MethodPlan, project: TypeScriptProject, imports: TypeScriptImports): Lines[] {
  const { call, input } = method
  const setup: string[] = ['const { controller, crud } = make()']
  const controllerArgs: string[] = []
  const crudArgs: string[] = []
  call.parameters.forEach((parameter, index) => {
    if (input && index === input.parameter) {
      setup.push(`const request = {} as unknown as ${imports.typeName(input.object.name)}`)
      controllerArgs.push('request')
      crudArgs.push('expect.anything()')
      return
    }
    const value = parameter.type ? sample(parameter.type, parameter.typeText, project, imports) : (parameter.default ?? '{}')
    setup.push(`const ${parameter.name} = ${value}`)
    controllerArgs.push(parameter.variadic ? `...[${parameter.name}]` : parameter.name)
    crudArgs.push(parameter.name)
  })
  const crud = `crud.${call.name}`
  const controllerCall = `controller.${methodName(method)}(${controllerArgs.join(', ')})`
  const verify = `expect(${crud}).toHaveBeenCalledWith(${crudArgs.join(', ')})`
  const resolve = call.async ? 'mockResolvedValue' : 'mockReturnValue'
  const awaited = call.async ? 'await ' : ''
  const test = (name: string, body: string[]): Lines => ['', `  it('${name}', async () => {`, ...body.map((line) => `    ${line}`), '  })']

  if (method.result.shape === 'none')
    return [test(`${methodName(method)} calls ${call.name}`, [...setup, `${awaited}${controllerCall}`, verify])]
  const value = method.notFound
    ? sample(method.result.item, '', project, imports)
    : sample(call.returns, call.returnsText.replace(/^Promise<(.*)>$/, '$1'), project, imports)
  const result = `const result = ${value}`
  if (method.notFound) {
    imports.value(project.notFound.name)
    const missing = absent(call.returnsText)
    const thrown = call.async
      ? `await expect(${controllerCall}).rejects.toThrow(${project.notFound.name})`
      : `expect(() => ${controllerCall}).toThrow(${project.notFound.name})`
    return [
      test(`${methodName(method)} returns what ${call.name} finds`, [
        ...setup,
        result,
        `${crud}.${resolve}(result)`,
        `expect(${awaited}${controllerCall}).toBeDefined()`,
        verify,
      ]),
      test(`${methodName(method)} throws NotFoundError when nothing is found`, [...setup, `${crud}.${resolve}(${missing})`, thrown]),
    ]
  }
  const check =
    method.output.kind === 'object'
      ? `expect(${awaited}${controllerCall}).toBeDefined()`
      : `expect(${awaited}${controllerCall}).toBe(result)`
  return [test(`${methodName(method)} returns what ${call.name} gives`, [...setup, result, `${crud}.${resolve}(result)`, check, verify])]
}

/** The test file of a controller. */
export function testFile(controller: ControllerPlan, project: TypeScriptProject, path: string): string {
  const imports = new TypeScriptImports(path, project.input.surface, {
    ...project.extra,
    [controllerName(controller)]: project.fileOf(controller),
  })
  imports.fromPackage('vitest', 'describe')
  imports.fromPackage('vitest', 'expect')
  imports.fromPackage('vitest', 'it')
  imports.fromPackage('vitest', 'vi')
  const name = controllerName(controller)
  imports.value(name)
  const component = imports.typeName(controller.component.name)
  const called = [...new Set(controller.methods.map((method) => method.call.name))]
  const tests = controller.methods.flatMap((method) => methodTests(method, project, imports))
  return `${lines(
    `/** Tests of ${name} over a simulated ${component}: each method passes the call on and returns its result. */`,
    imports.lines(),
    '',
    `/** A ${name} over a ${component} that only records its calls. */`,
    'function make() {',
    `  const crud = { ${called.map((operation) => `${operation}: vi.fn()`).join(', ')} }`,
    `  return { controller: new ${name}(crud as unknown as ${component}), crud }`,
    '}',
    '',
    `describe('${name}', () => {`,
    tests.map((test, index) => (index === 0 ? (test as string[]).slice(1) : test)),
    '})',
  )}\n`
}
