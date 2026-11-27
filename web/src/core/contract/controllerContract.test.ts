/**
 * Tests of the controller-contract and the notes every generated project gets.
 */
import { describe, expect, it } from 'vitest'
import { readCrud } from '../../app/crudInput.ts'
import { EXAMPLES } from '../../examples/index.ts'
import { buildDesign, NO_EDITS } from '../design/design.ts'
import { generateProject } from '../generators/registry.ts'
import { DEFAULT_SETTINGS } from '../generators/settings.ts'

function shopProject() {
  const shop = EXAMPLES.find((example) => example.id === 'shop')!
  const read = readCrud({ text: shop.text, language: 'java', objects: shop.objects ?? '' })
  if (read.state !== 'read' || !read.result.ok || !read.analysis) throw new Error('not read')
  const objects = read.objects.state === 'read' ? { matches: read.objects.matches, file: read.objects.file } : null
  return generateProject({
    surface: read.result.surface,
    design: buildDesign(read.analysis, NO_EDITS),
    objects,
    settings: { ...DEFAULT_SETTINGS, container: 'spring' },
  })!
}

describe('controllerContract', () => {
  it('describes each controller and operation as written, with nothing of HTTP', () => {
    const files = shopProject().files
    const contract = JSON.parse(files.find((file) => file.path === 'controller-contract.json')!.content)
    expect(contract).toMatchObject({
      format: 'controller-contract',
      version: 1,
      stack: { language: 'java', container: 'spring', execution: 'sync' },
      errors: [{ kind: 'notFound', name: 'NotFoundException', module: 'com.example.shop.controller' }],
    })
    const [controller] = contract.controllers
    expect(controller).toMatchObject({
      name: 'ProductController',
      module: 'com.example.shop.controller',
      calls: 'ProductService',
      resource: 'Product',
    })
    expect(controller.operations.map((operation: { name: string; kind: string }) => [operation.name, operation.kind])).toEqual([
      ['create', 'create'],
      ['get', 'get'],
      ['listByCategoryId', 'listByParent'],
      ['update', 'update'],
      ['delete', 'delete'],
      ['archiveProduct', 'custom'],
    ])
    const get = controller.operations[1]
    expect(get).toMatchObject({
      calls: 'getProduct',
      parameters: [{ name: 'id', role: 'key', type: 'Long', optional: false }],
      returns: { type: 'ProductRead', shape: 'one' },
      todo: false,
    })
    expect(controller.operations[2].parameters[0].role).toBe('filter')
    expect(controller.operations[0].parameters[0].role).toBe('body')
  })

  it('writes notes with what the project needs and what is left to the user', () => {
    const notes = shopProject().files.find((file) => file.path === 'CONTROLLERS.md')!.content
    expect(notes).toContain('# Controllers')
    expect(notes).toContain('- JUnit 5 (`org.junit.jupiter:junit-jupiter`) and Mockito (`org.mockito:mockito-core`)')
    expect(notes).toContain('- Spring (`org.springframework:spring-context`), for `@Component`.')
    expect(notes).toContain('- No controller for `ProductRepository`: a service manages its resource')
  })
})
