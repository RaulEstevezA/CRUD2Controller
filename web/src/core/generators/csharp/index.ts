/**
 * The C# generator: a `Controllers` namespace and folder next to the CRUD's layers, with one class per
 * controller, the response records, the `notFound` exception when the CRUD has none, the registration in
 * ASP.NET Core's container when the settings ask for it, and the xUnit tests.
 */
import { camel, words } from '../../analysis/words.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { lines } from '../text.ts'
import type { ControllerPlan, ResponseObject } from '../plan.ts'
import { article } from '../texts.ts'
import type { Generator, GeneratorInput } from '../types.ts'
import { controllerFile, controllerName, methodName, responseValues, summary, type CSharpProject } from './controller.ts'
import { mockable, testFile } from './tests.ts'
import { CSharpUsings } from './types.ts'

/** Last parts of a namespace or folder that name a layer: the controllers go in a sibling `Controllers`. */
const LAYER = /^(Services?|Repositor(y|ies)|Repos?|Daos?|Persistence|Data|Domain)$/

/** The namespace of the controllers: `App.Services` gives `App.Controllers`. */
export function controllerNamespace(namespace: string): string {
  if (namespace === '') return 'Controllers'
  const parts = namespace.split('.')
  if (LAYER.test(parts.at(-1)!)) parts.pop()
  return [...parts, 'Controllers'].join('.')
}

/** The folder of the controllers, from the file of a component: `src/App/Services/X.cs` gives `src/App/Controllers`. */
function controllersFolder(file: string | undefined): string {
  if (!file) return 'Controllers'
  const parts = file.replace(/\\/g, '/').split('/').slice(0, -1)
  if (parts.length > 0 && LAYER.test(parts.at(-1)!)) parts.pop()
  return [...parts, 'Controllers'].join('/')
}

/** The folder of the tests: `tests/App.Tests/Controllers` for a project in `src/App`, as `dotnet new` lays them out. */
function testsFolder(folder: string): { path: string; project: string | null } {
  const match = /^(?:(.*)\/)?src\/([^/]+)\//.exec(`${folder}/`)
  if (!match) return { path: 'tests/Controllers', project: null }
  return { path: `${match[1] ? `${match[1]}/` : ''}tests/${match[2]}.Tests/Controllers`, project: match[2] }
}

/** The response records, one file each. */
function responseFile(response: ResponseObject, namespace: string, input: GeneratorInput): string {
  const usings = new CSharpUsings(namespace, input.surface, input.objects)
  usings.name(response.entity.name)
  const fields = response.fields.map((pair) => response.entity.fields.find((field) => field.name === pair.entity)!)
  const parameters = fields.map((field) => `${field.type ? usings.type(field.type) : field.typeText} ${field.name}`)
  const variable = camel(words(response.entity.name))
  const { values, todos } = responseValues(response, variable)
  // The record is positional: its constructor takes every field in order
  const args = response.fields.map((pair) => values.get(pair.field) ?? 'default!')
  const built = args.join(', ').length > 80 ? `new(\n${args.map((arg) => `    ${arg}`).join(',\n')})` : `new(${args.join(', ')})`
  const header =
    parameters.join(', ').length > 80
      ? `(\n${parameters.map((parameter) => `    ${parameter}`).join(',\n')})`
      : `(${parameters.join(', ')})`
  const usingLines = usings.lines()
  return `${lines(
    usingLines,
    usingLines.length > 0 && '',
    `namespace ${namespace};`,
    '',
    summary(`What the controllers return of ${article(response.entity.name)}: its values, apart from the entity.`, ''),
    `public sealed record ${response.name}${header}`,
    '{',
    summary(`The response of ${article(response.entity.name)}.`, '    '),
    `    public static ${response.name} From(${response.entity.name} ${variable})`,
    '    {',
    todos.map((todo) => `        ${todo}`),
    `return ${built};`.split('\n').map((line) => `        ${line}`),
    '    }',
    '}',
  )}\n`
}

function notFoundFile(namespace: string): string {
  return `${lines(
    `namespace ${namespace};`,
    '',
    summary('What a controller throws when the CRUD finds nothing with the key it was given.', ''),
    'public class NotFoundException(string resource, object key) : Exception($"No {resource} has the key {key}")',
    '{',
    summary('The kind of row that was looked for.', '    '),
    '    public string Resource { get; } = resource;',
    '',
    summary('The key it was looked for by.', '    '),
    '    public object Key { get; } = key;',
    '}',
  )}\n`
}

/** The registration of the controllers in ASP.NET Core's container, called from `Program.cs`. */
function registrationFile(controllers: ControllerPlan[], namespace: string): string {
  return `${lines(
    'using Microsoft.Extensions.DependencyInjection;',
    '',
    `namespace ${namespace};`,
    '',
    summary('Registers the controllers in the dependency container: builder.Services.AddControllerLayer().', ''),
    'public static class ControllerRegistration',
    '{',
    summary('Adds every controller, scoped as the services they call usually are.', '    '),
    '    public static IServiceCollection AddControllerLayer(this IServiceCollection services)',
    '    {',
    controllers.map((controller) => `        services.AddScoped<${controllerName(controller)}>();`),
    '        return services;',
    '    }',
    '}',
  )}\n`
}

/** How the CRUD's own `notFound` exception is built, by its constructors; `null` when none fits. */
function ownNotFound(input: GeneratorInput): CSharpProject['notFound'] | null {
  const existing = input.plan.notFound.existing
  if (!existing) return null
  const constructors = existing.methods.filter((method) => method.constructor && !method.private)
  const shapes = constructors.map((constructor) => constructor.parameters.map((parameter) => parameter.type?.name ?? '').join(','))
  if (shapes.includes('string,object'))
    return { name: existing.name, create: (resource, key) => `new ${existing.name}("${resource}", ${key})` }
  if (shapes.includes('string'))
    return { name: existing.name, create: (resource, key) => `new ${existing.name}($"No ${resource} has the key {${key}}")` }
  if (constructors.length === 0 || shapes.includes('')) return { name: existing.name, create: () => `new ${existing.name}()` }
  return null
}

export const csharpGenerator: Generator = {
  language: 'csharp',
  containers: ['none', 'aspnet'],
  naming(input) {
    const shared = input.plan.controllers[0] ? controllerNamespace(input.plan.controllers[0].component.module) : 'Controllers'
    const own = ownNotFound(input)
    const existing = input.plan.notFound.existing
    return {
      controller: (controller) => ({ name: controllerName(controller), module: controllerNamespace(controller.component.module) }),
      method: methodName,
      notFound:
        own && existing
          ? { name: existing.name, module: input.surface.locations[existing.name]?.module ?? '' }
          : { name: 'NotFoundException', module: shared },
      responsesModule: shared,
    }
  },
  needs(settings) {
    return [
      'xUnit (`xunit.v3`) and NSubstitute (`NSubstitute`) in the test project, for the tests. The project uses the implicit usings of the SDK.',
      settings.container === 'aspnet' &&
        '`Microsoft.Extensions.DependencyInjection.Abstractions`, for `ControllerRegistration`; call `builder.Services.AddControllerLayer()` in `Program.cs`.',
    ].filter((line): line is string => typeof line === 'string')
  },
  untested(plan) {
    return plan.controllers
      .filter((controller) => !mockable(controller))
      .map((controller) => ({
        controller: controllerName(controller),
        reason: `${controller.component.name} is a class whose methods are not virtual: NSubstitute cannot stand in for it. An interface (I${controller.component.name}) would let the controller be tested.`,
      }))
  },
  generate(input: GeneratorInput): GeneratedFile[] {
    const { plan, surface } = input
    if (plan.controllers.length === 0) return []
    const first = plan.controllers[0]
    const namespace = controllerNamespace(first.component.module)
    const folder = controllersFolder(surface.locations[first.component.name]?.file)
    const own = ownNotFound(input)
    // The generated types are found by the controllers like any type of the CRUD
    const added = Object.fromEntries(
      [...(own ? [] : ['NotFoundException']), ...plan.responses.map((response) => response.name)].map((name) => [
        name,
        { module: namespace },
      ]),
    )
    const full: GeneratorInput = { ...input, surface: { ...surface, locations: { ...surface.locations, ...added } } }
    const project: CSharpProject = {
      input: full,
      namespaceOf: (controller) => controllerNamespace(controller.component.module),
      notFound: own ?? { name: 'NotFoundException', create: (resource, key) => `new NotFoundException("${resource}", ${key})` },
    }
    const files: GeneratedFile[] = []
    for (const controller of plan.controllers)
      files.push({ path: `${folder}/${controllerName(controller)}.cs`, content: controllerFile(controller, project) })
    for (const response of plan.responses)
      files.push({ path: `${folder}/${response.name}.cs`, content: responseFile(response, namespace, full) })
    if (!own) files.push({ path: `${folder}/NotFoundException.cs`, content: notFoundFile(namespace) })
    if (input.settings.container === 'aspnet')
      files.push({ path: `${folder}/ControllerRegistration.cs`, content: registrationFile(plan.controllers, namespace) })
    const tests = testsFolder(folder)
    const testNamespace = `${tests.project ?? namespace.split('.')[0]}.Tests.Controllers`
    for (const controller of plan.controllers.filter(mockable)) {
      files.push({ path: `${tests.path}/${controllerName(controller)}Tests.cs`, content: testFile(controller, project, testNamespace) })
    }
    return files
  },
}
