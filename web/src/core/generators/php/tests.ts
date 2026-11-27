/**
 * The PHPUnit tests of a PHP controller, over a simulated CRUD (`createMock`): each method passes the call
 * on and returns what the CRUD gives, and a `get` or `find` that finds nothing throws `NotFoundException`.
 * PHPUnit cannot stand in for a final class: a controller over one gets no tests (CONTROLLERS.md says so).
 */
import type { TypeRef } from '../../code/declarations.ts'
import { lines, type Lines } from '../text.ts'
import { pascal, type ControllerPlan, type MethodPlan } from '../plan.ts'
import { controllerName, methodName, type PhpProject } from './controller.ts'
import { PhpUses } from './uses.ts'

const simple = (name: string) => name.split('\\').pop()!

/** Values of the language's own types. */
const LITERALS: Record<string, string> = {
  int: '1',
  string: "'value'",
  float: '1.0',
  bool: 'true',
  array: '[]',
  iterable: '[]',
  list: '[]',
  mixed: "'value'",
  DateTimeImmutable: "new \\DateTimeImmutable('2026-01-01')",
  DateTimeInterface: "new \\DateTimeImmutable('2026-01-01')",
  DateTime: "new \\DateTime('2026-01-01')",
}

/** Whether PHPUnit can stand in for a component: an interface or a class that is not final. */
export const mockable = (controller: ControllerPlan) =>
  controller.component.declaration.kind === 'interface' || !controller.component.declaration.final

/** A value of a type for a test. */
function sample(type: TypeRef | null, project: PhpProject, uses: PhpUses, depth = 0): string {
  if (!type) return "'value'"
  const name = simple(type.name).replace(/^\\/, '')
  if (type.name === '|') return sample(type.args.find((option) => option.name.toLowerCase() !== 'null') ?? null, project, uses, depth)
  if (LITERALS[name]) return LITERALS[name]
  const declared = [...project.input.surface.types, ...(project.input.objects?.types ?? [])].find((candidate) => candidate.name === name)
  if (declared?.kind === 'enum' && declared.enumValues.length > 0) return `${uses.name(name)}::${declared.enumValues[0]}`
  if (declared && declared.kind === 'class' && !declared.abstract && depth < 3) {
    const constructor = declared.methods.find((method) => method.constructor)
    const required = constructor?.parameters.filter((parameter) => parameter.default === undefined) ?? []
    // Built for real, from values for what its constructor needs: a page is mapped, an entity read
    return `new ${uses.name(name)}(${required.map((parameter) => `${parameter.name}: ${sample(parameter.type, project, uses, depth + 1)}`).join(', ')})`
  }
  if (declared && declared.kind !== 'enum') return `$this->createStub(${uses.name(name)}::class)`
  return "'value'"
}

/** The tests of one method. */
function methodTests(method: MethodPlan, project: PhpProject, uses: PhpUses, component: string, controllerClass: string): Lines[] {
  const { call, input } = method
  const setup: string[] = []
  const controllerArgs: string[] = []
  const crudArgs: string[] = []
  call.parameters.forEach((parameter, index) => {
    if (input && index === input.parameter) {
      setup.push(`$request = ${sample({ name: input.object.name, args: [] }, project, uses)};`)
      controllerArgs.push('$request')
      crudArgs.push(`$this->isInstanceOf(${uses.name(input.entity.name)}::class)`)
      return
    }
    setup.push(`$${parameter.name} = ${sample(parameter.type, project, uses)};`)
    controllerArgs.push(`$${parameter.name}`)
    crudArgs.push(`$${parameter.name}`)
  })
  const expectCall = `$crud->expects($this->once())->method('${call.name}')${crudArgs.length > 0 ? `->with(${crudArgs.join(', ')})` : ''}`
  const controllerCall = `$controller->${methodName(method)}(${controllerArgs.join(', ')})`
  const name = (rest: string) => `test${pascal([...method.name, ...rest.split(' ')])}`
  // A test that checks no call of the CRUD stubs it: PHPUnit asks for a stub where nothing is expected
  const test = (title: string, body: string[], expects = true): Lines => [
    '',
    `    public function ${title}(): void`,
    '    {',
    `        $crud = $this->${expects ? 'createMock' : 'createStub'}(${component}::class);`,
    ...body.map((line) => `        ${line}`),
    '    }',
  ]
  const build = `$controller = new ${controllerClass}($crud);`
  if (method.result.shape === 'none') return [test(name(`calls ${call.name}`), [...setup, `${expectCall};`, build, `${controllerCall};`])]
  if (method.notFound) {
    uses.name(project.notFound.name)
    return [
      test(name(`returns what ${call.name} finds`), [
        ...setup,
        `${expectCall}->willReturn(${sample(method.result.item, project, uses)});`,
        build,
        `self::assertNotNull(${controllerCall});`,
      ]),
      test(
        name('throws not found when nothing is found'),
        [
          ...setup,
          `$crud->method('${call.name}')->willReturn(null);`,
          build,
          `$this->expectException(${project.notFound.name}::class);`,
          `${controllerCall};`,
        ],
        false,
      ),
    ]
  }
  const result = `$result = ${sample(call.returns, project, uses)};`
  const check =
    method.output.kind === 'object' ? `self::assertNotNull(${controllerCall});` : `self::assertSame($result, ${controllerCall});`
  return [test(name(`returns what ${call.name} gives`), [...setup, result, `${expectCall}->willReturn($result);`, build, check])]
}

/** The test class of a controller over a component PHPUnit can stand in for. */
export function testFile(controller: ControllerPlan, project: PhpProject, namespace: string): string {
  const uses = new PhpUses(namespace, project.input.surface, project.input.objects)
  uses.qualified('PHPUnit\\Framework\\TestCase')
  const name = controllerName(controller)
  uses.qualified(`${project.namespaceOf(controller)}\\${name}`)
  const component = uses.name(controller.component.name)
  const tests = controller.methods.flatMap((method) => methodTests(method, project, uses, component, name))
  return `${lines(
    '<?php',
    '',
    'declare(strict_types=1);',
    '',
    `namespace ${namespace};`,
    '',
    uses.lines(),
    '',
    `/** ${name} over a simulated ${component}: each method passes the call on and returns its result. */`,
    `final class ${name}Test extends TestCase`,
    '{',
    tests.map((item, index) => (index === 0 ? (item as string[]).slice(1) : item)),
    '}',
  )}\n`
}
