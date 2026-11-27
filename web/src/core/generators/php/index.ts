/**
 * The PHP generator: a `Controllers` namespace and folder next to the CRUD's layers (PSR-4), with one final
 * class per controller, the readonly response classes, the `notFound` exception when the CRUD has none, the
 * registration in Laravel's or Symfony's container when the settings ask for it, and the PHPUnit tests.
 */
import { camel, words } from '../../analysis/words.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { lines } from '../text.ts'
import type { ControllerPlan, ResponseObject } from '../plan.ts'
import { article } from '../texts.ts'
import type { Generator, GeneratorInput } from '../types.ts'
import { controllerFile, controllerName, docblock, responseValues, type PhpProject } from './controller.ts'
import { mockable, testFile } from './tests.ts'
import { PhpUses } from './uses.ts'

/** Last parts of a namespace or folder that name a layer: the controllers go in a sibling one. */
const LAYER = /^(Services?|Repositor(y|ies)|Repos?|Daos?|Persistence|Data|Domain)$/

/** The namespace of the controllers: `App\\Services` gives `App\\Controllers`, `App\\Service` gives `App\\Controller`. */
export function controllerNamespace(namespace: string): string {
  if (namespace === '') return 'Controllers'
  const parts = namespace.split('\\')
  const last = parts.at(-1)!
  if (!LAYER.test(last)) return [...parts, 'Controllers'].join('\\')
  return [...parts.slice(0, -1), /s$/.test(last) ? 'Controllers' : 'Controller'].join('\\')
}

/** The folder of the controllers, from the file of a component. */
function controllersFolder(file: string | undefined, namespace: string): string {
  const leaf = namespace.split('\\').pop()!
  if (!file) return `src/${leaf}`
  const parts = file.replace(/\\/g, '/').split('/').slice(0, -1)
  if (parts.length > 0 && LAYER.test(parts.at(-1)!)) parts.pop()
  return [...parts, leaf].join('/')
}

/** The response classes, one file each: readonly, built from the entity by `fromEntity`. */
function responseFile(response: ResponseObject, namespace: string, input: GeneratorInput): string {
  const uses = new PhpUses(namespace, input.surface, input.objects)
  uses.name(response.entity.name)
  const variable = camel(words(response.entity.name))
  const parameters = response.fields.map((pair) => {
    const field = response.entity.fields.find((candidate) => candidate.name === pair.entity)!
    uses.type(field.type)
    // A property the entity may leave empty can be null in the response too
    const type = field.typeText === '' ? 'mixed' : field.typeText
    return `public ${type} $${pair.field}`
  })
  const { values, todos } = responseValues(response, variable)
  const args = response.fields.map((pair) => `${pair.field}: ${values.get(pair.field) ?? 'null'}`)
  const useLines = uses.lines()
  return `${lines(
    '<?php',
    '',
    'declare(strict_types=1);',
    '',
    `namespace ${namespace};`,
    '',
    useLines,
    useLines.length > 0 && '',
    docblock(`What the controllers return of ${article(response.entity.name)}: its values, apart from the entity.`, ''),
    `final readonly class ${response.name}`,
    '{',
    '    public function __construct(',
    parameters.map((parameter) => `        ${parameter},`),
    '    ) {',
    '    }',
    '',
    docblock(`The response of ${article(response.entity.name)}.`, '    '),
    `    public static function fromEntity(${response.entity.name} $${variable}): self`,
    '    {',
    todos.map((todo) => `        ${todo}`),
    '        return new self(',
    args.map((arg) => `            ${arg},`),
    '        );',
    '    }',
    '}',
  )}\n`
}

function notFoundFile(namespace: string): string {
  return `${lines(
    '<?php',
    '',
    'declare(strict_types=1);',
    '',
    `namespace ${namespace};`,
    '',
    '/** What a controller throws when the CRUD finds nothing with the key it was given. */',
    'final class NotFoundException extends \\RuntimeException',
    '{',
    '    public function __construct(public readonly string $resource, public readonly mixed $key)',
    '    {',
    '        parent::__construct("No {$resource} has the key " . json_encode($key));',
    '    }',
    '}',
  )}\n`
}

/** Laravel: a service provider that registers the controllers, added to `bootstrap/providers.php`. */
function laravelProvider(controllers: ControllerPlan[], namespace: string): string {
  return `${lines(
    '<?php',
    '',
    'declare(strict_types=1);',
    '',
    `namespace ${namespace};`,
    '',
    'use Illuminate\\Support\\ServiceProvider;',
    '',
    '/** Registers the controllers in the container: add it to bootstrap/providers.php. */',
    'final class ControllerServiceProvider extends ServiceProvider',
    '{',
    '    public function register(): void',
    '    {',
    controllers.map((controller) => `        $this->app->scoped(${controllerName(controller)}::class);`),
    '    }',
    '}',
  )}\n`
}

/** Symfony: the controllers' namespace autowired, imported from `config/services.yaml`. */
function symfonyServices(namespace: string, folder: string): string {
  return `${lines(
    '# The controllers, built by the container with what their constructors ask for.',
    '# Import it from config/services.yaml: imports: [{ resource: controllers.yaml }]',
    'services:',
    '    _defaults:',
    '        autowire: true',
    '        autoconfigure: true',
    '        public: true',
    '',
    // A plain YAML key keeps the namespace's backslashes as they are; the path is relative to config/
    `    ${namespace}\\:`,
    `        resource: '../${folder}/'`,
  )}\n`
}

/** How the CRUD's own `notFound` exception is built, by its constructor; `null` when none fits. */
function ownNotFound(input: GeneratorInput): PhpProject['notFound'] | null {
  const existing = input.plan.notFound.existing
  if (!existing) return null
  const constructor = existing.methods.find((method) => method.constructor)
  const required = constructor?.parameters.filter((parameter) => parameter.default === undefined).length ?? 0
  if (required === 2) return { name: existing.name, create: (resource, key) => `new ${existing.name}('${resource}', ${key})` }
  if (required <= 1)
    return { name: existing.name, create: (resource, key) => `new ${existing.name}("No ${resource} has the key " . json_encode(${key}))` }
  return null
}

export const phpGenerator: Generator = {
  language: 'php',
  containers: ['none', 'laravel', 'symfony'],
  generate(input: GeneratorInput): GeneratedFile[] {
    const { plan, surface } = input
    if (plan.controllers.length === 0) return []
    const first = plan.controllers[0]
    const namespace = controllerNamespace(first.component.module)
    const folder = controllersFolder(surface.locations[first.component.name]?.file, namespace)
    const own = ownNotFound(input)
    const added = Object.fromEntries(
      [...(own ? [] : ['NotFoundException']), ...plan.responses.map((response) => response.name)].map((name) => [
        name,
        { module: namespace },
      ]),
    )
    const full: GeneratorInput = { ...input, surface: { ...surface, locations: { ...surface.locations, ...added } } }
    const project: PhpProject = {
      input: full,
      namespaceOf: (controller) => controllerNamespace(controller.component.module),
      notFound: own ?? { name: 'NotFoundException', create: (resource, key) => `new NotFoundException('${resource}', ${key})` },
    }
    const files: GeneratedFile[] = []
    for (const controller of plan.controllers)
      files.push({ path: `${folder}/${controllerName(controller)}.php`, content: controllerFile(controller, project) })
    for (const response of plan.responses)
      files.push({ path: `${folder}/${response.name}.php`, content: responseFile(response, namespace, full) })
    if (!own) files.push({ path: `${folder}/NotFoundException.php`, content: notFoundFile(namespace) })
    if (input.settings.container === 'laravel')
      files.push({ path: `${folder}/ControllerServiceProvider.php`, content: laravelProvider(plan.controllers, namespace) })
    if (input.settings.container === 'symfony') files.push({ path: 'config/controllers.yaml', content: symfonyServices(namespace, folder) })
    // Tests follow the usual autoload-dev of Composer: `Tests\\` in tests/
    const testNamespace = `Tests\\${namespace.split('\\').pop()}`
    for (const controller of plan.controllers.filter(mockable)) {
      files.push({
        path: `tests/${namespace.split('\\').pop()}/${controllerName(controller)}Test.php`,
        content: testFile(controller, project, testNamespace),
      })
    }
    return files
  },
}
