/**
 * The Python generator: a `controllers` package next to the CRUD's layers, with one module per controller,
 * the response dataclasses, the `notFound` error when the CRUD has none, and the pytest tests.
 */
import { words } from '../../analysis/words.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { lines } from '../text.ts'
import type { ControllerPlan, ResponseObject } from '../plan.ts'
import { article } from '../texts.ts'
import type { Generator, GeneratorInput } from '../types.ts'
import {
  construction,
  controllerFile,
  controllerName,
  docstring,
  methodName,
  responseArguments,
  snake,
  valueType,
  type PythonProject,
} from './controller.ts'
import { moduleOfFile, PythonImports } from './modules.ts'
import { testFile, testModule } from './tests.ts'

/** Folders that name a layer: the controllers go in a sibling `controllers` package. */
const LAYER = /^(services?|repositor(y|ies)|repos?|daos?|persistence|data|domain|crud)$/

/** Words of a module's name that say its layer: `product_service` gives `product`. */
const ROLE = /^(service|services|repository|repositories|repo|dao)$/

/** The folder of the controllers package, from the file of a component: `app/services/product.py` gives `app/controllers`. */
function controllersFolder(file: string | undefined): string {
  if (!file) return 'controllers'
  const parts = file.replace(/\\/g, '/').split('/').slice(0, -1)
  if (parts.length > 0 && LAYER.test(parts.at(-1)!)) parts.pop()
  return [...parts, 'controllers'].join('/')
}

/** The file name of a controller's module: the component's own without its layer, else its resource. */
function controllerStem(controller: ControllerPlan, file: string | undefined): string {
  const own = file
    ? file
        .replace(/\\/g, '/')
        .split('/')
        .pop()!
        .replace(/\.pyi?$/, '')
    : ''
  const kept = words(own).filter((word) => !ROLE.test(word))
  if (own !== '' && own !== '__init__' && kept.length > 0) return snake(kept)
  return snake(controller.name.slice(0, -1))
}

/** The response dataclasses, one module for every entity the controllers return. */
function responsesFile(responses: ResponseObject[], module: string, input: GeneratorInput, extra: Record<string, string>): string {
  const imports = new PythonImports(module, input.surface, extra)
  imports.from('dataclasses', 'dataclass')
  const classes = responses.map((response) => {
    imports.name(response.entity.name)
    const variable = snake(words(response.entity.name))
    const fields = response.fields.map((pair) => {
      const field = response.entity.fields.find((candidate) => candidate.name === pair.entity)!
      return `    ${pair.field}: ${valueType(field, imports, imports.moduleOf(response.entity.name))}`
    })
    const { args, todos } = responseArguments(response, variable)
    return [
      '',
      '',
      '@dataclass(frozen=True)',
      `class ${response.name}:`,
      ...docstring(`What the controllers return of ${article(response.entity.name)}: its values, apart from the entity.`, '    '),
      '',
      ...fields,
      '',
      '    @classmethod',
      `    def from_entity(cls, ${variable}: ${response.entity.name}) -> "${response.name}":`,
      ...docstring(`The response of ${article(response.entity.name)}.`, '        '),
      ...todos.map((todo) => `        ${todo}`),
      ...construction('cls', args, '        '),
    ]
  })
  return `${lines('"""What the controllers return of each entity: its values, apart from the entity."""', '', imports.lines(), classes)}\n`
}

const ERRORS = `"""What the controllers raise when the CRUD finds nothing."""


class NotFoundError(Exception):
    """No row has the key a controller was given."""

    def __init__(self, resource: str, key: object) -> None:
        super().__init__(f"No {resource} has the key {key!r}")
        self.resource = resource
        self.key = key
`

/** How the CRUD's own `notFound` error is built, by its `__init__`; `null` when it has none or none fits. */
function ownNotFound(input: GeneratorInput): PythonProject['notFound'] | null {
  const existing = input.plan.notFound.existing
  if (!existing) return null
  const init = existing.methods.find((method) => method.constructor)
  const count = init?.parameters.filter((parameter) => parameter.default === undefined && !parameter.variadic).length ?? 0
  if (count === 2) return { name: existing.name, create: (resource, key) => `${existing.name}("${resource}", ${key})` }
  if (count === 1 || !init)
    return { name: existing.name, create: (resource, key) => `${existing.name}(f"No ${resource} has the key {${key}!r}")` }
  return null
}

/** Where the controllers package goes and how its modules are named, shared by the files and the contract. */
function layout(input: GeneratorInput) {
  const fileOf = (controller: ControllerPlan) => input.surface.locations[controller.component.name]?.file
  const folder = controllersFolder(input.plan.controllers[0] ? fileOf(input.plan.controllers[0]) : undefined)
  const packageModule = moduleOfFile(`${folder}/__init__.py`)
  return {
    folder,
    packageModule,
    moduleOf: (controller: ControllerPlan) => `${packageModule}.${controllerStem(controller, fileOf(controller))}`,
  }
}

export const pythonGenerator: Generator = {
  language: 'python',
  containers: ['none'],
  naming(input) {
    const { packageModule, moduleOf } = layout(input)
    const own = ownNotFound(input)
    const existing = input.plan.notFound.existing
    const location = existing ? input.surface.locations[existing.name] : undefined
    return {
      controller: (controller) => ({ name: controllerName(controller), module: moduleOf(controller) }),
      method: methodName,
      notFound:
        own && existing
          ? { name: existing.name, module: location?.file ? moduleOfFile(location.file) : '' }
          : { name: 'NotFoundError', module: `${packageModule}.errors` },
      responsesModule: `${packageModule}.responses`,
    }
  },
  needs: () => ['pytest (`pytest`), as a development dependency, for the tests. The CRUD is simulated with `unittest.mock`.'],
  untested: () => [],
  generate(input: GeneratorInput): GeneratedFile[] {
    const { plan, surface } = input
    if (plan.controllers.length === 0) return []
    const fileOf = (controller: ControllerPlan) => surface.locations[controller.component.name]?.file
    const folder = controllersFolder(fileOf(plan.controllers[0]))
    const packageModule = moduleOfFile(`${folder}/__init__.py`)
    const moduleOf = (controller: ControllerPlan) => `${packageModule}.${controllerStem(controller, fileOf(controller))}`
    const own = ownNotFound(input)
    const extra: Record<string, string> = {}
    for (const response of plan.responses) extra[response.name] = `${packageModule}.responses`
    if (!own) extra.NotFoundError = `${packageModule}.errors`
    // The outside objects are imported from where the user's file says, when it says
    const objectsModule = input.objects?.name ? moduleOfFile(input.objects.name) : null
    if (objectsModule) for (const type of input.objects!.types) extra[type.name] = objectsModule
    const project: PythonProject = {
      input,
      moduleOf,
      extra,
      notFound: own ?? { name: 'NotFoundError', create: (resource, key) => `NotFoundError("${resource}", ${key})` },
    }
    const files: GeneratedFile[] = [
      { path: `${folder}/__init__.py`, content: '"""The controllers: the entry points of the operations of the CRUD."""\n' },
    ]
    for (const controller of plan.controllers)
      files.push({ path: `${folder}/${moduleOf(controller).split('.').pop()}.py`, content: controllerFile(controller, project) })
    if (plan.responses.length > 0)
      files.push({ path: `${folder}/responses.py`, content: responsesFile(plan.responses, `${packageModule}.responses`, input, extra) })
    if (!own) files.push({ path: `${folder}/errors.py`, content: ERRORS })
    for (const controller of plan.controllers)
      files.push({ path: `tests/${testModule(controller)}.py`, content: testFile(controller, project) })
    return files
  },
}
