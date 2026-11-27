/**
 * Tests of the controller plan: which controllers are written, what each method calls, converts and leaves
 * as a `TODO`, in every language alike.
 */
import { describe, expect, it } from 'vitest'
import { readCrud, type CrudInput } from '../../app/crudInput.ts'
import { EXAMPLES } from '../../examples/index.ts'
import { buildDesign, editOperation, NO_EDITS, type DesignEdits } from '../design/design.ts'
import type { CodeFile } from '../code/declarations.ts'
import { javaReader } from '../importers/code/java.ts'
import { readConversions } from '../objects/conversions.ts'
import { planProject } from './plan.ts'
import { DEFAULT_SETTINGS, type GenerationSettings } from './settings.ts'

function plan(input: CrudInput, edits: DesignEdits = NO_EDITS, settings: GenerationSettings = DEFAULT_SETTINGS) {
  const read = readCrud(input)
  if (read.state !== 'read' || !read.result.ok || !read.analysis) throw new Error('not read')
  const objects = read.objects.state === 'read' ? read.objects.matches : []
  return planProject({ surface: read.result.surface, design: buildDesign(read.analysis, edits), objects, settings })
}

const shop = EXAMPLES.find((example) => example.id === 'shop')!
const library = EXAMPLES.find((example) => example.id === 'library')!

const REPOSITORIES_ONLY = `package app;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

@Entity
public class Order {
    @Id private Long id;
    private String number;
    private Long customerId;
}

public interface OrderRepository extends JpaRepository<Order, Long> {
    Optional<Order> findByNumber(String number);
}
`

describe('planProject', () => {
  it('writes a controller for each service, and none for the repository behind it', () => {
    const project = plan({ text: shop.text, language: 'java', objects: '' })
    expect(project.controllers.map((controller) => controller.name.join(' '))).toEqual(['product controller'])
    expect(project.behind).toEqual(['ProductRepository'])
    expect(project.controllers[0].dependency).toEqual(['product', 'service'])
  })

  it('names the methods after their kind when the controller has one of each', () => {
    const [controller] = plan({ text: shop.text, language: 'java', objects: '' }).controllers
    expect(controller.methods.map((method) => [method.name.join(' '), method.call.name, method.kind])).toEqual([
      ['create', 'createProduct', 'create'],
      ['get', 'getProduct', 'get'],
      ['list by category id', 'listProductsByCategoryId', 'listByParent'],
      ['update', 'updatePrice', 'update'],
      ['delete', 'deleteProduct', 'delete'],
      ['archive product', 'archiveProduct', 'custom'],
    ])
    // The service returns its own DTO: nothing to convert, no TODO
    expect(controller.methods.every((method) => method.output.kind === 'none' && method.todos.length === 0)).toBe(true)
  })

  it('takes the request instead of the entity and returns the response the user gave', () => {
    const text = `package app;
@Entity public class Product { @Id private Long id; private String name; private String sku; }
public record CreateProductRequest(String name, String code) {}
public record ProductResponse(Long id, String name, String label) {}
public interface ProductService {
    Product create(Product product);
    Optional<Product> findById(Long id);
}
`
    const [controller] = plan({ text, language: 'java', objects: '' }).controllers
    expect(controller.methods.map((method) => method.output.kind)).toEqual(['object', 'object'])
    const [create, get] = controller.methods
    // The request and the response are only used when the user gave them as outside objects
    expect(create.input).toBeNull()
    expect(get.notFound).toBe(true)

    const objects = `public record CreateProductRequest(String name, String code) {}
public record ProductResponse(Long id, String name, String label) {}
`
    const [withObjects] = plan({ text: text.replace(/public record .*\n/g, ''), language: 'java', objects }).controllers
    const [createWith, getWith] = withObjects.methods
    expect(createWith.input?.object.name).toBe('CreateProductRequest')
    expect(createWith.input?.fields).toEqual([
      { entity: 'id', field: null },
      { entity: 'name', field: 'name' },
      { entity: 'sku', field: null },
    ])
    expect(getWith.output.kind === 'object' && getWith.output.object.name).toBe('ProductResponse')
    expect(getWith.todos).toEqual([{ code: 'outputField', field: 'label' }])
    expect(createWith.todos).toEqual([
      { code: 'inputField', field: 'id' },
      { code: 'inputField', field: 'sku' },
      { code: 'outputField', field: 'label' },
    ])
  })

  it("calls the conversions of the user's Mapper code instead of copying fields, with no TODO left", () => {
    const text = `package app;
@Entity public class Product { @Id private Long id; private String name; private String sku; }
public interface ProductService {
    Product create(Product product);
}
`
    const objects =
      'public record CreateProductRequest(String name, String code) {}\npublic record ProductResponse(Long id, String label) {}\n'
    const read = readCrud({ text, language: 'java', objects })
    if (read.state !== 'read' || !read.result.ok || !read.analysis || read.objects.state !== 'read') throw new Error('not read')
    const mapper =
      'class ProductMapper { static Product toProduct(CreateProductRequest r) { return null; } static ProductResponse toResponse(Product p) { return null; } }'
    const conversions = readConversions((javaReader.read(mapper) as { ok: true; file: CodeFile }).file)
    const [controller] = planProject({
      surface: read.result.surface,
      design: buildDesign(read.analysis, NO_EDITS),
      objects: read.objects.matches,
      conversions,
      settings: DEFAULT_SETTINGS,
    }).controllers
    const [create] = controller.methods
    expect(create.input?.mapper?.call).toEqual({ kind: 'static', owner: 'ProductMapper', name: 'toProduct' })
    expect(create.output.kind === 'object' && create.output.object.mapper?.call.name).toBe('toResponse')
    expect(create.todos).toEqual([])
  })

  it('writes one response DTO per entity, or returns the entity when the settings say so', () => {
    const project = plan({ text: REPOSITORIES_ONLY, language: 'java', objects: '' })
    expect(project.responses.map((response) => [response.name, response.fields.map((field) => field.field)])).toEqual([
      ['OrderResponse', ['id', 'number', 'customerId']],
    ])
    const entities = plan({ text: REPOSITORIES_ONLY, language: 'java', objects: '' }, NO_EDITS, { ...DEFAULT_SETTINGS, response: 'entity' })
    expect(entities.responses).toEqual([])
    expect(entities.controllers[0].methods.every((method) => method.output.kind === 'none')).toBe(true)
  })

  it('calls a repository when there is no service, with a TODO on every write', () => {
    const [controller] = plan({ text: REPOSITORIES_ONLY, language: 'java', objects: '' }).controllers
    expect(controller.onlyRepository).toBe(true)
    expect(controller.methods.map((method) => [method.name.join(' '), method.call.name, method.notFound, method.todos])).toEqual([
      ['find by number', 'findByNumber', true, []],
      ['list', 'findAll', false, []],
      ['create', 'save', false, [{ code: 'noService' }]],
      ['get', 'findById', true, []],
      ['delete', 'deleteById', false, [{ code: 'noService' }]],
    ])
  })

  it('passes an operation that waits for review on as it is, with a TODO, until the user confirms it', () => {
    const input = { text: library.text, language: 'python' as const, objects: '' }
    const loan = plan(input).controllers.find((controller) => controller.component.name === 'LoanService')!
    const getLoan = loan.methods.find((method) => method.call.name === 'get_loan')!
    expect([getLoan.kind, getLoan.proposed, getLoan.pending, getLoan.todos]).toEqual([
      'custom',
      'get',
      'review',
      [{ code: 'pending', state: 'review', proposed: 'get' }],
    ])
    expect(getLoan.name).toEqual(['get', 'loan'])

    const confirmed = plan(input, editOperation(NO_EDITS, 'LoanService', 'get_loan(loan_id)', { confirmed: true }))
    const sure = confirmed.controllers
      .find((controller) => controller.component.name === 'LoanService')!
      .methods.find((method) => method.call.name === 'get_loan')!
    expect([sure.kind, sure.pending, sure.todos, sure.name]).toEqual(['get', null, [], ['get']])
  })

  it('leaves out the operations the user excluded, and the components with none left', () => {
    const edits = editOperation(NO_EDITS, 'ProductService', 'archiveProduct(Long)', { included: false })
    const [controller] = plan({ text: shop.text, language: 'java', objects: '' }, edits).controllers
    expect(controller.methods.map((method) => method.call.name)).not.toContain('archiveProduct')
  })

  it("uses the CRUD's own error for a missing row when it declares one", () => {
    const own = plan({
      text: `${REPOSITORIES_ONLY}\npublic class NotFoundException extends RuntimeException {}\n`,
      language: 'java',
      objects: '',
    })
    expect(own.notFound.existing?.name).toBe('NotFoundException')
    expect(plan({ text: REPOSITORIES_ONLY, language: 'java', objects: '' }).notFound.existing).toBeNull()
  })
})
