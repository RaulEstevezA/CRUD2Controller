/**
 * The TypeScript generator: a `controllers` folder next to the CRUD's layers, with one file per controller,
 * the response interfaces and the functions that build them, the `notFound` error when the CRUD has none,
 * and the Vitest tests.
 */
import { camel, words } from '../../analysis/words.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { lines } from '../text.ts'
import type { ControllerPlan, ResponseObject } from '../plan.ts'
import { article } from '../texts.ts'
import type { Generator, GeneratorInput } from '../types.ts'
import {
  controllerFile,
  controllerName,
  jsdoc,
  methodName,
  responseFunction,
  responseLiteral,
  type TypeScriptProject,
} from './controller.ts'
import { TypeScriptImports } from './modules.ts'
import { testFile } from './tests.ts'

/** Folders that name a layer: the controllers go in a sibling `controllers` folder. */
const LAYER = /^(services?|repositor(y|ies)|repos?|daos?|persistence|data|domain)$/

/** Words of a file name that say its layer: `product.service.ts` gives `product.controller.ts`. */
const ROLE = /^(service|repository|repo|dao)$/

function controllersFolder(file: string | undefined): string {
  if (!file) return 'src/controllers'
  const parts = file.replace(/\\/g, '/').split('/').slice(0, -1)
  if (parts.length > 0 && LAYER.test(parts.at(-1)!)) parts.pop()
  return [...parts, 'controllers'].join('/')
}

/** The file name of a controller: the component's with `controller` for its layer, else its resource's. */
function controllerFileName(controller: ControllerPlan, file: string | undefined): string {
  const own = file
    ? file
        .replace(/\\/g, '/')
        .split('/')
        .pop()!
        .replace(/\.(ts|mts|cts)$/, '')
    : ''
  if (own !== '' && own !== 'index') {
    // `product.service` and `product-service` keep their style; `product` stays as it is
    const separator = own.includes('.') ? '.' : own.includes('-') ? '-' : own.includes('_') ? '_' : null
    if (separator) {
      const parts = own.split(separator)
      if (ROLE.test(parts.at(-1)!.toLowerCase())) return `${[...parts.slice(0, -1), 'controller'].join(separator)}.ts`
    }
    const kept = words(own).filter((word) => !ROLE.test(word))
    if (kept.length > 0) return `${kept.length === words(own).length ? own : camel(kept)}.ts`
  }
  return `${words(controller.name.slice(0, -1).join(' ')).join('-')}.ts`
}

/** The interfaces of the responses and the functions that build them from the entities. */
function responsesFile(responses: ResponseObject[], path: string, input: GeneratorInput, extra: Record<string, string>): string {
  const imports = new TypeScriptImports(path, input.surface, extra)
  const blocks = responses.map((response) => {
    imports.typeName(response.entity.name)
    const variable = camel(words(response.entity.name))
    const fields = response.fields.map((pair) => {
      const field = response.entity.fields.find((candidate) => candidate.name === pair.entity)!
      imports.type(field.type)
      return `  ${pair.field}${field.optional ? '?' : ''}: ${field.typeText || 'unknown'}`
    })
    const value = responseLiteral(response, variable)
    return [
      '',
      ...jsdoc(`What the controllers return of ${article(response.entity.name)}: its values, apart from the entity.`, ''),
      `export interface ${response.name} {`,
      ...fields,
      '}',
      '',
      ...jsdoc(`The response of ${article(response.entity.name)}.`, ''),
      `export function ${responseFunction(response)}(${variable}: ${response.entity.name}): ${response.name} {`,
      ...value.todos.map((todo) => `  ${todo}`),
      `  return ${value.complete ? value.text : `${value.text} as ${response.name}`}`,
      '}',
    ]
  })
  return `${lines('/** What the controllers return of each entity: its values, apart from the entity. */', imports.lines(), blocks)}\n`
}

const ERRORS = `/** What the controllers throw when the CRUD finds nothing. */

/** No row has the key a controller was given. */
export class NotFoundError extends Error {
  constructor(
    readonly resource: string,
    readonly key: unknown,
  ) {
    super(\`No \${resource} has the key \${JSON.stringify(key)}\`)
    this.name = 'NotFoundError'
  }
}
`

/** How the CRUD's own `notFound` error is built, by its constructor; `null` when none fits. */
function ownNotFound(input: GeneratorInput): TypeScriptProject['notFound'] | null {
  const existing = input.plan.notFound.existing
  if (!existing) return null
  const constructor = existing.methods.find((method) => method.constructor)
  const required = constructor?.parameters.filter((parameter) => !parameter.optional && parameter.default === undefined).length ?? 0
  if (required === 2) return { name: existing.name, create: (resource, key) => `new ${existing.name}('${resource}', ${key})` }
  if (required <= 1)
    return {
      name: existing.name,
      create: (resource, key) => `new ${existing.name}(\`No ${resource} has the key \${JSON.stringify(${key})}\`)`,
    }
  return null
}

export const typescriptGenerator: Generator = {
  language: 'typescript',
  containers: ['none', 'nestjs'],
  naming(input) {
    const { plan, surface } = input
    const folder = controllersFolder(plan.controllers[0] ? surface.locations[plan.controllers[0].component.name]?.file : undefined)
    const own = ownNotFound(input)
    const existing = plan.notFound.existing
    return {
      controller: (controller) => ({
        name: controllerName(controller),
        module: `${folder}/${controllerFileName(controller, surface.locations[controller.component.name]?.file)}`,
      }),
      method: methodName,
      notFound:
        own && existing
          ? { name: existing.name, module: surface.locations[existing.name]?.file ?? '' }
          : { name: 'NotFoundError', module: `${folder}/errors.ts` },
      responsesModule: `${folder}/responses.ts`,
    }
  },
  needs(settings) {
    return [
      'Vitest (`vitest`), as a development dependency, for the tests.',
      settings.container === 'nestjs' &&
        'NestJS (`@nestjs/common` and `reflect-metadata`), for `@Injectable()`, with `experimentalDecorators` and `emitDecoratorMetadata` in `tsconfig.json`.',
    ].filter((line): line is string => typeof line === 'string')
  },
  untested: () => [],
  generate(input: GeneratorInput): GeneratedFile[] {
    const { plan, surface } = input
    if (plan.controllers.length === 0) return []
    const sourceOf = (controller: ControllerPlan) => surface.locations[controller.component.name]?.file
    const folder = controllersFolder(sourceOf(plan.controllers[0]))
    const names = new Map<ControllerPlan, string>()
    for (const controller of plan.controllers) {
      let name = controllerFileName(controller, sourceOf(controller))
      // Two components of one file get a file each, by their controller's name
      if ([...names.values()].includes(name)) name = `${words(controller.name.join(' ')).join('-')}.ts`
      names.set(controller, name)
    }
    const fileOf = (controller: ControllerPlan) => `${folder}/${names.get(controller)}`
    const own = ownNotFound(input)
    const extra: Record<string, string> = {}
    for (const response of plan.responses) {
      extra[response.name] = `${folder}/responses.ts`
      extra[responseFunction(response)] = `${folder}/responses.ts`
    }
    if (!own) extra.NotFoundError = `${folder}/errors.ts`
    if (input.objects?.name) for (const type of input.objects.types) extra[type.name] = input.objects.name
    const project: TypeScriptProject = {
      input,
      fileOf,
      extra,
      notFound: own ?? { name: 'NotFoundError', create: (resource, key) => `new NotFoundError('${resource}', ${key})` },
    }
    // Tests go in the CRUD's test folder when it has the usual one, else next to the sources
    const root = folder.split('/')[0] === 'src' ? '' : `${folder.split('/').slice(0, -2).join('/')}`
    const testFolder = `${root === '' ? '' : `${root}/`}test/controllers`
    const files: GeneratedFile[] = []
    for (const controller of plan.controllers) files.push({ path: fileOf(controller), content: controllerFile(controller, project) })
    if (plan.responses.length > 0)
      files.push({ path: `${folder}/responses.ts`, content: responsesFile(plan.responses, `${folder}/responses.ts`, input, extra) })
    if (!own) files.push({ path: `${folder}/errors.ts`, content: ERRORS })
    for (const controller of plan.controllers) {
      const path = `${testFolder}/${names.get(controller)!.replace(/\.ts$/, '.test.ts')}`
      files.push({ path, content: testFile(controller, project, path) })
    }
    return files
  },
}
