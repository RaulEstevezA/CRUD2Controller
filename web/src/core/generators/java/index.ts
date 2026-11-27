/**
 * The Java generator: the controllers, the response DTOs they return, the `notFound` error when the CRUD has
 * none, and their tests, in the packages and folders of a Maven or Gradle project.
 */
import type { TypeRef } from '../../code/declarations.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { lines, LINE_WIDTH } from '../text.ts'
import { article } from '../texts.ts'
import type { ControllerPlan, ResponseObject } from '../plan.ts'
import type { Generator, GeneratorInput } from '../types.ts'
import { buildObject, returnObject } from './access.ts'
import { controllerFile, controllerName, methodName, responseValues, type JavaProject } from './controller.ts'
import { testFile } from './tests.ts'
import { JavaImports } from './types.ts'

/** Last words of a package that name a layer: the controllers go in a sibling package. */
const LAYER = /^(services?|repositor(y|ies)|repos?|daos?|persistence|data|domain)$/

/** The package of the controllers of a component: `app.services` gives `app.controllers`. */
export function controllerPackage(module: string): string {
  if (module === '') return ''
  const parts = module.split('.')
  const last = parts.at(-1)!
  if (LAYER.test(last)) return [...parts.slice(0, -1), /s$/.test(last) ? 'controllers' : 'controller'].join('.')
  return `${module}.controller`
}

/** The folder of a package's sources: the CRUD's own when its files say where they are. */
function sourceRoot(input: GeneratorInput, kind: 'main' | 'test'): string {
  for (const component of input.plan.controllers.map((controller) => controller.component)) {
    const location = input.surface.locations[component.name]
    const path = location?.file?.replace(/\\/g, '/')
    const packagePath = location?.module.replace(/\./g, '/')
    if (path && packagePath !== undefined) {
      const at = packagePath === '' ? path.lastIndexOf('/') + 1 : path.lastIndexOf(`${packagePath}/`)
      if (at >= 0) {
        const root = path.slice(0, at)
        return kind === 'main' ? root : root.replace(/src\/main\//, 'src/test/')
      }
    }
  }
  return `src/${kind}/java/`
}

const pathOf = (root: string, packageName: string, name: string) =>
  `${root}${packageName === '' ? '' : `${packageName.replace(/\./g, '/')}/`}${name}.java`

/** The response DTO of an entity: a record with its fields and a `from` that reads them. */
function responseFile(response: ResponseObject, packageName: string, input: GeneratorInput): string {
  const imports = new JavaImports(packageName, input.surface, input.objects)
  imports.name(response.entity.name)
  const fields = response.fields.map((pair) => response.entity.fields.find((field) => field.name === pair.entity)!)
  const components = fields.map((field) => `${field.type ? imports.type(field.type as TypeRef) : field.typeText} ${field.name}`)
  const variable = response.entity.name[0].toLowerCase() + response.entity.name.slice(1)
  const record = { ...response.entity, kind: 'record' as const, name: response.name, fields, methods: [] }
  const { values, todos } = responseValues(response, fields, variable)
  const built = buildObject(record, 'response', values)
  const header = [
    packageName !== '' && `package ${packageName};`,
    packageName !== '' && '',
    ...imports.lines(),
    imports.lines().length > 0 && '',
  ]
  return `${lines(
    header,
    `/** What the controllers return of ${article(response.entity.name)}: its values, apart from the entity. */`,
    recordHeader(response.name, components),
    `    /** The response of ${article(response.entity.name)}. */`,
    `    public static ${response.name} from(${response.entity.name} ${variable}) {`,
    todos.map((todo) => `        ${todo}`),
    returnObject(record, 'response', built).map((line) => `        ${line}`),
    '    }',
    '}',
  )}\n`
}

/** `public record Name(fields) {`, one field per line when they do not fit in one. */
function recordHeader(name: string, components: string[]): string[] {
  const line = `public record ${name}(${components.join(', ')}) {`
  if (line.length <= LINE_WIDTH) return [line]
  return [
    `public record ${name}(`,
    ...components.map((component, index) => `        ${component}${index < components.length - 1 ? ',' : ''}`),
    ') {',
  ]
}

/** The `notFound` error written next to the controllers when the CRUD declares none. */
function notFoundFile(packageName: string): string {
  return `${lines(
    packageName !== '' && `package ${packageName};`,
    packageName !== '' && '',
    '/** What a controller raises when the CRUD finds nothing with the key it was given. */',
    'public class NotFoundException extends RuntimeException {',
    '    private final String resource;',
    '    private final Object key;',
    '',
    '    public NotFoundException(String resource, Object key) {',
    '        super("No " + resource + " has the key " + key);',
    '        this.resource = resource;',
    '        this.key = key;',
    '    }',
    '',
    '    /** The kind of row that was looked for. */',
    '    public String getResource() {',
    '        return resource;',
    '    }',
    '',
    '    /** The key it was looked for by. */',
    '    public Object getKey() {',
    '        return key;',
    '    }',
    '}',
  )}\n`
}

/** How the CRUD's own `notFound` error is built, by the constructors it declares; `null` when none fits. */
function ownNotFound(input: GeneratorInput): JavaProject['notFound'] | null {
  const existing = input.plan.notFound.existing
  if (!existing) return null
  const module = input.surface.locations[existing.name]?.module ?? ''
  const constructors = existing.methods.filter((method) => method.constructor && !method.private)
  const types = (index: number) => constructors.map((constructor) => constructor.parameters.map((parameter) => parameter.type?.name))[index]
  const at = (shape: string[]) => constructors.findIndex((_, index) => types(index).join(',') === shape.join(','))
  if (at(['String', 'Object']) >= 0)
    return { name: existing.name, module, create: (resource, key) => `new ${existing.name}("${resource}", ${key})` }
  if (at(['String']) >= 0)
    return { name: existing.name, module, create: (resource, key) => `new ${existing.name}("No ${resource} has the key " + ${key})` }
  if (constructors.length === 0 || at([]) >= 0) return { name: existing.name, module, create: () => `new ${existing.name}()` }
  return null
}

export const javaGenerator: Generator = {
  language: 'java',
  containers: ['none', 'spring', 'cdi'],
  naming(input) {
    const shared = input.plan.controllers[0] ? controllerPackage(input.plan.controllers[0].component.module) : ''
    const own = ownNotFound(input)
    return {
      controller: (controller) => ({ name: controllerName(controller), module: controllerPackage(controller.component.module) }),
      method: methodName,
      notFound: own ? { name: own.name, module: own.module } : { name: 'NotFoundException', module: shared },
      responsesModule: shared,
    }
  },
  needs(settings) {
    return [
      'JUnit 5 (`org.junit.jupiter:junit-jupiter`) and Mockito (`org.mockito:mockito-core`), as test dependencies, for the tests.',
      settings.container === 'spring' && 'Spring (`org.springframework:spring-context`), for `@Component`.',
      settings.container === 'cdi' &&
        'Jakarta CDI (`jakarta.enterprise:jakarta.enterprise.cdi-api` and `jakarta.inject:jakarta.inject-api`), for `@ApplicationScoped` and `@Inject`.',
    ].filter((line): line is string => typeof line === 'string')
  },
  // Mockito's inline mock maker stands in for any class, final ones too
  untested: () => [],
  generate(input: GeneratorInput): GeneratedFile[] {
    const { plan } = input
    if (plan.controllers.length === 0) return []
    const packageOf = (controller: ControllerPlan) => controllerPackage(controller.component.module)
    const shared = packageOf(plan.controllers[0])
    const own = ownNotFound(input)
    const notFound = own ?? {
      name: 'NotFoundException',
      module: shared,
      create: (resource: string, key: string) => `new NotFoundException("${resource}", ${key})`,
    }
    // The generated error and responses are found by the controllers like any type of the CRUD
    const added = Object.fromEntries(
      [...(own ? [] : ['NotFoundException']), ...plan.responses.map((response) => response.name)].map((name) => [name, { module: shared }]),
    )
    const surface = { ...input.surface, locations: { ...input.surface.locations, ...added } }
    const full: JavaProject = { input: { ...input, surface }, packageOf, notFound }
    const main = sourceRoot(input, 'main')
    const test = sourceRoot(input, 'test')
    const files: GeneratedFile[] = []
    for (const controller of plan.controllers) {
      files.push({ path: pathOf(main, packageOf(controller), controllerName(controller)), content: controllerFile(controller, full) })
    }
    for (const response of plan.responses)
      files.push({ path: pathOf(main, shared, response.name), content: responseFile(response, shared, full.input) })
    if (!own) files.push({ path: pathOf(main, shared, 'NotFoundException'), content: notFoundFile(shared) })
    for (const controller of plan.controllers) {
      files.push({ path: pathOf(test, packageOf(controller), `${controllerName(controller)}Test`), content: testFile(controller, full) })
    }
    return files
  },
}
