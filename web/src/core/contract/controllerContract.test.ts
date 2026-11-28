/**
 * Tests of the controller-contract and the notes every generated project gets.
 */
import { describe, expect, it } from 'vitest'
import { readCrud } from '../../app/crudInput.ts'
import { EXAMPLES } from '../../examples/index.ts'
import { buildDesign, NO_EDITS } from '../design/design.ts'
import { generateProject } from '../generators/registry.ts'
import { DEFAULT_SETTINGS } from '../generators/settings.ts'
import { errorKindOf, fieldKind } from './controllerContract.ts'

function shopProject(contract?: string) {
  const shop = EXAMPLES.find((example) => example.id === 'shop')!
  const read = readCrud({ text: shop.text, language: 'java', objects: shop.objects ?? '', contract })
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
      errors: [
        { kind: 'notFound', name: 'NotFoundException', module: 'com.example.shop.controller' },
        // Declared by `getProduct` (`throws ProductNotFoundException`), not in the code given: no module known
        { kind: 'notFound', name: 'ProductNotFoundException', module: '' },
      ],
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
      errors: ['notFound'],
      todo: false,
    })
    expect(get.parameters[0].kind).toBe('integer')
    expect(controller.operations[2].parameters[0]).toMatchObject({ role: 'filter', field: 'categoryId', kind: 'integer' })
    expect(controller.operations[0].parameters[0].role).toBe('body')
  })

  it('describes each field of the types with its kind and whether it may be missing', () => {
    const contract = JSON.parse(shopProject().files.find((file) => file.path === 'controller-contract.json')!.content)
    const request = contract.types.find((type: { name: string }) => type.name === 'ProductCreate')
    expect(request.fields).toEqual([
      { name: 'sku', type: 'String', kind: 'string', optional: false },
      { name: 'name', type: 'String', kind: 'string', optional: false },
      { name: 'price', type: 'BigDecimal', kind: 'decimal', optional: false },
      { name: 'categoryId', type: 'Long', kind: 'integer', optional: false },
    ])
  })

  it("passes on the errors and the update style DB2CRUD's contract says", () => {
    const crud = JSON.stringify({
      format: 'crud-contract',
      version: 1,
      stack: { language: 'java' },
      errors: [{ kind: 'conflict', name: 'ConflictException', module: 'com.example.shop.errors' }],
      types: [],
      services: [{ name: 'ProductService', operations: [{ name: 'createProduct', kind: 'create', errors: ['conflict', 'validation'] }] }],
    })
    const contract = JSON.parse(shopProject(crud).files.find((file) => file.path === 'controller-contract.json')!.content)
    // A kind the contract has no type for (validation) is left out
    expect(contract.controllers[0].operations[0].errors).toEqual(['conflict'])
    expect(contract.errors).toContainEqual({ kind: 'conflict', name: 'ConflictException', module: 'com.example.shop.errors' })
  })

  it('reads the kind of an error and of a type by their names', () => {
    expect(errorKindOf('DuplicateSkuException')).toBe('conflict')
    expect(errorKindOf('OrderNotFoundError')).toBe('notFound')
    expect(errorKindOf('InvalidPriceException')).toBe('validation')
    expect(errorKindOf('PaymentDeclinedException')).toBeNull()
    expect(fieldKind({ name: 'Optional', args: [{ name: 'LocalDate', args: [] }] }, new Set())).toBe('date')
    expect(fieldKind({ name: 'List', args: [{ name: 'String', args: [] }] }, new Set())).toBe('array')
    expect(fieldKind({ name: 'Address', args: [] }, new Set(['Address']))).toBe('object')
  })

  it('writes notes with what the project needs and what is left to the user', () => {
    const notes = shopProject().files.find((file) => file.path === 'CONTROLLERS.md')!.content
    expect(notes).toContain('# Controllers')
    expect(notes).toContain('- JUnit 5 (`org.junit.jupiter:junit-jupiter`) and Mockito (`org.mockito:mockito-core`)')
    expect(notes).toContain('- Spring (`org.springframework:spring-context`), for `@Component`.')
    expect(notes).toContain('- No controller for `ProductRepository`: a service manages its resource')
  })
})
