/**
 * The JUnit 5 tests of a Java controller, over a simulated CRUD (Mockito): each method passes the call on
 * and returns what the CRUD gives, and a `get` or `find` that finds nothing raises `notFound`. No database
 * and no framework are needed to run them.
 */
import type { TypeDecl, TypeRef } from '../../code/declarations.ts'
import { lines, type Lines } from '../text.ts'
import { pascal, type ControllerPlan, type MethodPlan } from '../plan.ts'
import { controllerName, dependencyName, methodName, type JavaProject } from './controller.ts'
import { isPrimitive, javaType, JavaImports } from './types.ts'

const simple = (name: string) => name.split('.').pop()!

/** Literal values of the JDK's own types, which cannot be mocked. */
const LITERALS: Record<string, (imports: JavaImports) => string> = {
  String: () => '"value"',
  Long: () => '1L',
  long: () => '1L',
  Integer: () => '1',
  int: () => '1',
  Short: () => '(short) 1',
  short: () => '(short) 1',
  Byte: () => '(byte) 1',
  byte: () => '(byte) 1',
  Double: () => '1.0',
  double: () => '1.0',
  Float: () => '1.0f',
  float: () => '1.0f',
  Boolean: () => 'true',
  boolean: () => 'true',
  Character: () => "'a'",
  char: () => "'a'",
  Object: () => '"value"',
  BigDecimal: (imports) => `${imports.name('BigDecimal')}.ONE`,
  BigInteger: (imports) => `${imports.name('BigInteger')}.ONE`,
  UUID: (imports) => `${imports.name('UUID')}.fromString("00000000-0000-0000-0000-000000000001")`,
  LocalDate: (imports) => `${imports.name('LocalDate')}.of(2026, 1, 1)`,
  LocalDateTime: (imports) => `${imports.name('LocalDateTime')}.of(2026, 1, 1, 0, 0)`,
  LocalTime: (imports) => `${imports.name('LocalTime')}.of(12, 0)`,
  OffsetDateTime: (imports) =>
    `${imports.qualified('java.time.OffsetDateTime')}.of(2026, 1, 1, 0, 0, 0, 0, ${imports.qualified('java.time.ZoneOffset')}.UTC)`,
  ZonedDateTime: (imports) =>
    `${imports.qualified('java.time.ZonedDateTime')}.of(2026, 1, 1, 0, 0, 0, 0, ${imports.qualified('java.time.ZoneOffset')}.UTC)`,
  Instant: (imports) => `${imports.name('Instant')}.EPOCH`,
  Duration: (imports) => `${imports.name('Duration')}.ZERO`,
}

/** Collections, built empty or with one value. */
const COLLECTIONS: Record<string, string> = {
  List: 'List',
  Collection: 'List',
  Iterable: 'List',
  ArrayList: 'List',
  Set: 'Set',
  Map: 'Map',
}

/** A value of a type for a test: a literal, a collection, a record built from values, or a mock. */
function sample(type: TypeRef, project: JavaProject, imports: JavaImports, depth = 0): string {
  const name = simple(type.name)
  if (type.name === '[]') return `new ${javaType(type.args[0]).replace(/<.*>/, '')}[0]`
  if (LITERALS[name]) return LITERALS[name](imports)
  if (/^[A-Z]$/.test(name)) return 'null'
  if (COLLECTIONS[name]) {
    const factory = imports.name(COLLECTIONS[name])
    if (name === 'Map') return `${factory}.of()`
    // `List.of(null)` throws: a type parameter gives an empty list
    const item = type.args[0] && depth < 2 ? sample(type.args[0], project, imports, depth + 1) : 'null'
    return item === 'null' ? `${factory}.of()` : `${factory}.of(${item})`
  }
  if (name === 'Optional')
    return type.args[0]
      ? `${imports.name('Optional')}.of(${sample(type.args[0], project, imports, depth + 1)})`
      : `${imports.name('Optional')}.empty()`
  if (name === 'Stream') return `${imports.name('Stream')}.of(${type.args[0] ? sample(type.args[0], project, imports, depth + 1) : ''})`
  if ((name === 'Page' || name === 'Slice') && !project.input.surface.locations[name]) {
    const impl = imports.qualified(`org.springframework.data.domain.${name}Impl`)
    return `new ${impl}<>(${imports.name('List')}.of())`
  }
  const declared: TypeDecl | undefined = [...project.input.surface.types, ...(project.input.objects?.types ?? [])].find(
    (candidate) => candidate.name === name,
  )
  if (declared?.kind === 'enum' && declared.enumValues.length > 0) return `${imports.name(name)}.${declared.enumValues[0]}`
  if (declared?.kind === 'record' && depth < 3) {
    const fields = declared.fields.filter((field) => !field.static)
    // A generic record (`Page<T>`) is built with the diamond
    const diamond = declared.typeParameters.length > 0 ? '<>' : ''
    return `new ${imports.name(name)}${diamond}(${fields.map((field) => (field.type ? sample(field.type, project, imports, depth + 1) : 'null')).join(', ')})`
  }
  // A nested type (`Order.Line`) is named through its outer type
  imports.type(type)
  return `mock(${type.name}.class)`
}

/** The argument matcher of a value the controller builds itself, which the test cannot hold. */
function anyOf(type: TypeRef): string {
  if (isPrimitive(type)) return `any${type.name[0].toUpperCase()}${type.name.slice(1)}()`
  return `any(${type.name}.class)`
}

/** The name of a test: `getThrowsNotFoundWhenNothingIsFound`. */
const testName = (method: MethodPlan, rest: string) => `${methodName(method)}${pascal(rest.split(' '))}`

/** The tests of one method. */
function methodTests(controller: ControllerPlan, method: MethodPlan, project: JavaProject, imports: JavaImports): Lines[] {
  const { call, input } = method
  const dependency = dependencyName(controller)
  // Values for the controller: the CRUD's arguments, or the request in place of the entity
  const declarations: string[] = []
  const controllerArgs: string[] = []
  const crudArgs: string[] = []
  call.parameters.forEach((parameter, index) => {
    if (input && index === input.parameter) {
      declarations.push(`${imports.name(input.object.name)} request = ${sample({ name: input.object.name, args: [] }, project, imports)};`)
      controllerArgs.push('request')
      crudArgs.push(anyOf({ name: input.entity.name, args: [] }))
      return
    }
    const type = parameter.type ?? { name: 'Object', args: [] }
    const variable = parameter.name
    declarations.push(`${imports.type(type)} ${variable} = ${sample(type, project, imports)};`)
    controllerArgs.push(variable)
    crudArgs.push(variable)
  })
  // Mockito needs matchers for every argument once one is a matcher
  const matched = input ? crudArgs.map((arg) => (/^any/.test(arg) ? arg : `eq(${arg})`)) : crudArgs
  const crudCall = `${dependency}.${call.name}(${matched.join(', ')})`
  const controllerCall = `controller.${methodName(method)}(${controllerArgs.join(', ')})`
  const indent = (items: string[]) => items.map((item) => `        ${item}`)
  const test = (name: string, body: string[]): Lines => ['', '    @Test', `    void ${name}() {`, ...indent(body), '    }']

  if (method.result.shape === 'none' || !call.returns) {
    return [
      test(testName(method, `calls ${call.name}`), [
        ...declarations,
        `${controllerCall};`,
        `verify(${dependency}).${call.name}(${matched.join(', ')});`,
      ]),
    ]
  }
  const returns = call.returns
  const result = `${imports.type(returns)} result = ${sample(returns, project, imports)};`
  const converted = method.output.kind === 'object'
  const tests: Lines[] = []
  if (method.notFound) {
    const empty = `${imports.name('Optional')}.empty()`
    tests.push(
      test(testName(method, `returns what ${call.name} finds`), [
        ...declarations,
        result,
        `when(${crudCall}).thenReturn(result);`,
        `assertNotNull(${controllerCall});`,
      ]),
      test(testName(method, 'throws not found when nothing is found'), [
        ...declarations,
        `when(${crudCall}).thenReturn(${empty});`,
        `assertThrows(${imports.name(project.notFound.name)}.class, () -> ${controllerCall});`,
      ]),
    )
    return tests
  }
  const check = converted ? `assertNotNull(${controllerCall});` : `assertSame(result, ${controllerCall});`
  tests.push(
    test(testName(method, `returns what ${call.name} gives`), [...declarations, result, `when(${crudCall}).thenReturn(result);`, check]),
  )
  return tests
}

/** The test class of a controller. */
export function testFile(controller: ControllerPlan, project: JavaProject): string {
  const packageName = project.packageOf(controller)
  const imports = new JavaImports(packageName, project.input.surface, project.input.objects)
  imports.qualified('org.junit.jupiter.api.Test')
  imports.staticImport('org.junit.jupiter.api.Assertions.*')
  imports.staticImport('org.mockito.Mockito.*')
  const name = controllerName(controller)
  const component = imports.name(controller.component.name)
  const dependency = dependencyName(controller)
  const tests = controller.methods.flatMap((method) => methodTests(controller, method, project, imports))
  return `${lines(
    packageName !== '' && `package ${packageName};`,
    packageName !== '' && '',
    imports.lines(),
    '',
    `/** ${name} over a simulated ${component}: each method passes the call on and returns its result. */`,
    '@SuppressWarnings("unchecked")',
    `class ${name}Test {`,
    `    private final ${component} ${dependency} = mock(${component}.class);`,
    `    private final ${name} controller = new ${name}(${dependency});`,
    tests,
    '}',
  )}\n`
}
