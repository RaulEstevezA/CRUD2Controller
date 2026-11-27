/**
 * The xUnit tests of a C# controller, over a simulated CRUD (NSubstitute): each method passes the call on
 * and returns what the CRUD gives, and a `get` or `find` that finds nothing throws `NotFoundException`.
 * NSubstitute simulates interfaces and abstract classes; a controller over a concrete class gets no tests,
 * as its methods cannot be replaced (CONTROLLERS.md says so).
 */
import type { TypeRef } from '../../code/declarations.ts'
import { lines, type Lines } from '../text.ts'
import { pascal, type ControllerPlan, type MethodPlan } from '../plan.ts'
import { controllerName, methodName, type CSharpProject } from './controller.ts'
import { csharpType, CSharpUsings } from './types.ts'

const simple = (name: string) => name.split('.').pop()!

/** Values of the language's own types. */
const LITERALS: Record<string, string> = {
  int: '1',
  long: '1L',
  short: '(short)1',
  byte: '(byte)1',
  bool: 'true',
  decimal: '1m',
  double: '1.0',
  float: '1.0f',
  char: "'a'",
  string: '"value"',
  Guid: 'Guid.Empty',
  DateTime: 'DateTime.UnixEpoch',
  DateTimeOffset: 'DateTimeOffset.UnixEpoch',
  DateOnly: 'DateOnly.MinValue',
  TimeOnly: 'TimeOnly.MinValue',
  TimeSpan: 'TimeSpan.Zero',
  object: 'new object()',
}

const LISTS = new Set(['List', 'IList', 'IReadOnlyList', 'IEnumerable', 'ICollection', 'IReadOnlyCollection'])

/** Whether a component can be simulated: an interface, or an abstract class. */
export const mockable = (controller: ControllerPlan) =>
  controller.component.declaration.kind === 'interface' || controller.component.declaration.abstract

/** A value of a type for a test. */
function sample(type: TypeRef | null, project: CSharpProject, usings: CSharpUsings, depth = 0): string {
  if (!type) return 'default!'
  const name = simple(type.name)
  if (LITERALS[name]) return LITERALS[name]
  if (name === '[]') return `Array.Empty<${usings.type(type.args[0])}>()`
  if (LISTS.has(name)) return `new List<${type.args[0] ? usings.type(type.args[0]) : 'object'}>()`
  if (name === 'Dictionary' || name === 'IDictionary' || name === 'IReadOnlyDictionary')
    return `new Dictionary<${type.args.map((arg) => usings.type(arg)).join(', ')}>()`
  const declared = [...project.input.surface.types, ...(project.input.objects?.types ?? [])].find((candidate) => candidate.name === name)
  if (declared?.kind === 'enum' && declared.enumValues.length > 0) return `${usings.name(name)}.${declared.enumValues[0]}`
  const text = usings.type({ ...type, nullable: false })
  if (declared && depth < 3) {
    const constructor = declared.methods.find((method) => method.constructor && method.parameters.length > 0)
    // A positional record or a class with a primary constructor is built from values; a class with properties as it is
    // The generic parameters of the type (`Page<T>`) stand for the arguments of this use (`Page<Product>`)
    const bound = new Map(declared.typeParameters.map((parameter, index) => [parameter, type.args[index]]))
    const bind = (ref: TypeRef | null): TypeRef | null =>
      ref && (bound.get(ref.name) ?? { ...ref, args: ref.args.map((arg) => bind(arg)!) })
    if (constructor)
      return `new ${text}(${constructor.parameters.map((parameter) => sample(bind(parameter.type), project, usings, depth + 1)).join(', ')})`
    if (declared.kind !== 'interface' && !declared.abstract) return `new ${text}()`
  }
  if (declared && (declared.kind === 'interface' || declared.abstract)) {
    usings.namespace('NSubstitute')
    return `Substitute.For<${text}>()`
  }
  return 'default!'
}

/** The tests of one method. */
function methodTests(method: MethodPlan, project: CSharpProject, usings: CSharpUsings): Lines[] {
  const { call, input } = method
  const setup: string[] = []
  const controllerArgs: string[] = []
  const crudArgs: string[] = []
  call.parameters.forEach((parameter, index) => {
    if (input && index === input.parameter) {
      setup.push(`var request = ${sample({ name: input.object.name, args: [] }, project, usings)};`)
      controllerArgs.push('request')
      crudArgs.push(`Arg.Any<${usings.name(input.entity.name)}>()`)
      return
    }
    const type = parameter.type ? usings.type(parameter.type) : 'object'
    setup.push(`${type} ${parameter.name} = ${sample(parameter.type, project, usings)};`)
    controllerArgs.push(parameter.name)
    crudArgs.push(parameter.name)
  })
  const crudCall = `crud.${call.name}(${crudArgs.join(', ')})`
  const awaited = call.async ? 'await ' : ''
  const controllerCall = `controller.${methodName(method)}(${controllerArgs.join(', ')})`
  const name = (rest: string) => `${methodName(method)}${pascal(rest.split(' '))}`
  const test = (title: string, body: string[]): Lines => [
    '',
    '    [Fact]',
    `    public ${call.async ? 'async Task' : 'void'} ${title}()`,
    '    {',
    ...body.map((line) => `        ${line}`),
    '    }',
  ]
  if (method.result.shape === 'none' || !call.returns) {
    return [
      test(name(`calls ${call.name}`), [
        ...setup,
        `${awaited}${controllerCall};`,
        `${awaited}crud.Received(1).${call.name}(${crudArgs.join(', ')});`,
      ]),
    ]
  }
  const value = call.async ? (call.returns.args[0] ?? null) : call.returns
  if (method.notFound) {
    usings.name(project.notFound.name)
    const found = method.result.item
    const missing = `(${value ? csharpType(value) : 'object?'})null`
    const thrown = call.async
      ? `await Assert.ThrowsAsync<${project.notFound.name}>(() => ${controllerCall});`
      : `Assert.Throws<${project.notFound.name}>(() => ${controllerCall});`
    return [
      test(name(`returns what ${call.name} finds`), [
        ...setup,
        `${crudCall}.Returns(${sample(found, project, usings)});`,
        `Assert.NotNull(${awaited}${controllerCall});`,
      ]),
      test(name('throws not found when nothing is found'), [...setup, `${crudCall}.Returns(${missing});`, thrown]),
    ]
  }
  const result = `var result = ${sample(value, project, usings)};`
  const check =
    method.output.kind === 'object' ? `Assert.NotNull(${awaited}${controllerCall});` : `Assert.Equal(result, ${awaited}${controllerCall});`
  return [test(name(`returns what ${call.name} gives`), [...setup, result, `${crudCall}.Returns(result);`, check])]
}

/** The test class of a controller over a component that can be simulated. */
export function testFile(controller: ControllerPlan, project: CSharpProject, namespace: string): string {
  const usings = new CSharpUsings(namespace, project.input.surface, project.input.objects)
  usings.namespace('NSubstitute')
  usings.namespace('Xunit')
  usings.namespace(project.namespaceOf(controller))
  const name = controllerName(controller)
  const component = usings.name(controller.component.name)
  const tests = controller.methods.flatMap((method) => methodTests(method, project, usings))
  return `${lines(
    usings.lines(),
    '',
    `namespace ${namespace};`,
    '',
    `/// <summary>${name} over a simulated ${component}: each method passes the call on and returns its result.</summary>`,
    `public class ${name}Tests`,
    '{',
    `    private readonly ${component} crud = Substitute.For<${component}>();`,
    `    private readonly ${name} controller;`,
    '',
    `    public ${name}Tests()`,
    '    {',
    `        controller = new ${name}(crud);`,
    '    }',
    tests,
    '}',
  )}\n`
}
