/**
 * The pytest tests of a Python controller, over a simulated CRUD (`unittest.mock.create_autospec`): each
 * method passes the call on and returns what the CRUD gives, and a `get` or `find` that finds nothing
 * raises `NotFoundError`. Asynchronous methods run with `asyncio.run`, so no plugin is needed.
 */
import { words } from '../../analysis/words.ts'
import type { TypeRef } from '../../code/declarations.ts'
import { lines, type Lines } from '../text.ts'
import type { ControllerPlan, MethodPlan } from '../plan.ts'
import { controllerName, methodName, snake, type PythonProject } from './controller.ts'
import { PythonImports } from './modules.ts'

const simple = (name: string) => name.split('.').pop()!

/** Values of the builtin and standard types. */
const LITERALS: Record<string, (imports: PythonImports) => string> = {
  int: () => '1',
  str: () => '"value"',
  float: () => '1.0',
  bool: () => 'True',
  bytes: () => 'b"value"',
  Decimal: (imports) => (imports.from('decimal', 'Decimal'), 'Decimal("1")'),
  UUID: (imports) => (imports.from('uuid', 'UUID'), 'UUID(int=1)'),
  datetime: (imports) => (imports.from('datetime', 'datetime'), 'datetime(2026, 1, 1)'),
  date: (imports) => (imports.from('datetime', 'date'), 'date(2026, 1, 1)'),
}

/** A value of a type for a test: a literal, a collection, a dataclass built from values, or a `Mock`. */
function sample(type: TypeRef | null, project: PythonProject, imports: PythonImports, depth = 0): string {
  if (!type) return 'Mock()'
  const name = simple(type.name).replace(/^["']|["']$/g, '')
  if (LITERALS[name]) return LITERALS[name](imports)
  if (name === '|') return sample(type.args.find((option) => option.name !== 'None') ?? null, project, imports, depth)
  if (name === 'Optional') return sample(type.args[0] ?? null, project, imports, depth)
  if (/^(list|Sequence|Iterable|set|frozenset|tuple)$/.test(name)) {
    const item = type.args[0] && depth < 2 ? sample(type.args[0], project, imports, depth + 1) : null
    if (name === 'set' || name === 'frozenset') return item ? `{${item}}` : 'set()'
    if (name === 'tuple') return item ? `(${item},)` : '()'
    return item ? `[${item}]` : '[]'
  }
  if (/^(dict|Mapping)$/.test(name)) return '{}'
  const declared = project.input.surface.types.find((candidate) => candidate.name === name)
  if (declared?.kind === 'enum' && declared.enumValues.length > 0) return `${imports.name(name)}.${declared.enumValues[0]}`
  // A page of the CRUD is built for real: the controller rebuilds it with `replace`. Anything else is a `Mock`
  const page =
    declared?.annotations.some((annotation) => simple(annotation.name) === 'dataclass') &&
    declared.fields.some((field) => field.name === 'items')
  if (declared && page && depth < 3) {
    const args = declared.fields
      .filter((field) => !field.static)
      .map((field) => `${field.name}=${sample(field.type, project, imports, depth + 1)}`)
    return `${imports.name(name)}(${args.join(', ')})`
  }
  return 'Mock()'
}

/** The tests of one method. */
function methodTests(method: MethodPlan, project: PythonProject, imports: PythonImports): Lines[] {
  const { call, input } = method
  const setup: string[] = ['controller, crud = make()']
  const controllerArgs: string[] = []
  const crudArgs: string[] = []
  call.parameters.forEach((parameter, index) => {
    if (input && index === input.parameter) {
      setup.push('request = Mock()')
      controllerArgs.push('request')
      crudArgs.push('ANY')
      imports.from('unittest.mock', 'ANY')
      return
    }
    setup.push(`${parameter.name} = ${sample(parameter.type, project, imports)}`)
    controllerArgs.push(parameter.variadic ? `*[${parameter.name}]` : parameter.name)
    crudArgs.push(parameter.variadic ? `*[${parameter.name}]` : parameter.name)
  })
  const run = (expression: string) => (call.async ? `asyncio.run(${expression})` : expression)
  if (call.async) imports.module('asyncio')
  const controllerCall = run(`controller.${methodName(method)}(${controllerArgs.join(', ')})`)
  const crud = `crud.${call.name}`
  const verify = `${crud}.assert_called_once_with(${crudArgs.join(', ')})`
  const test = (name: string, body: string[]): Lines => [
    '',
    '',
    `def test_${methodName(method)}_${name}() -> None:`,
    ...body.map((line) => `    ${line}`),
  ]

  if (method.result.shape === 'none') return [test(`calls_${call.name}`, [...setup, controllerCall, verify])]
  const result = `${crud}.return_value = result = ${sample(method.result.shape === 'optional' && method.notFound ? (method.result.item ?? null) : call.returns, project, imports)}`
  if (method.notFound) {
    imports.module('pytest')
    imports.name(project.notFound.name)
    return [
      test(`returns_what_${call.name}_finds`, [...setup, result, `assert ${controllerCall} is not None`, verify]),
      test('raises_not_found_when_nothing_is_found', [
        ...setup,
        `${crud}.return_value = None`,
        `with pytest.raises(${project.notFound.name}):`,
        `    ${controllerCall}`,
      ]),
    ]
  }
  const check = method.output.kind === 'object' ? `assert ${controllerCall} is not None` : `assert ${controllerCall} is result`
  return [test(`returns_what_${call.name}_gives`, [...setup, result, check, verify])]
}

/** The test module of a controller. */
export function testFile(controller: ControllerPlan, project: PythonProject): string {
  const imports = new PythonImports('', project.input.surface, project.extra)
  imports.from('unittest.mock', 'Mock')
  imports.from('unittest.mock', 'create_autospec')
  const name = controllerName(controller)
  imports.from(project.moduleOf(controller), name)
  const component = imports.name(controller.component.name)
  const tests = controller.methods.flatMap((method) => methodTests(method, project, imports))
  return `${lines(
    `"""Tests of ${name} over a simulated ${component}: each method passes the call on and returns its result."""`,
    '',
    imports.lines(),
    '',
    '',
    `def make() -> tuple[${name}, Mock]:`,
    `    """A ${name} over a ${component} that only records its calls."""`,
    `    crud = create_autospec(${component}, instance=True)`,
    `    return ${name}(crud), crud`,
    tests,
  )}\n`
}

/** The name of a controller's test module: `test_product_controller.py`. */
export const testModule = (controller: ControllerPlan) => `test_${snake(words(controllerName(controller)))}`
