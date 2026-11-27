/**
 * Tests of the Java generator. That the code compiles and its tests pass is checked in Docker
 * (verification/); these check what each file says.
 */
import { describe, expect, it } from 'vitest'
import { readCrud, type CrudInput } from '../../../app/crudInput.ts'
import { EXAMPLES } from '../../../examples/index.ts'
import { buildDesign, NO_EDITS } from '../../design/design.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { planProject } from '../plan.ts'
import { DEFAULT_SETTINGS, type GenerationSettings } from '../settings.ts'
import { controllerPackage, javaGenerator } from './index.ts'

function generate(input: CrudInput, settings: GenerationSettings = DEFAULT_SETTINGS): GeneratedFile[] {
  const read = readCrud(input)
  if (read.state !== 'read' || !read.result.ok || !read.analysis) throw new Error('not read')
  const objects = read.objects.state === 'read' ? read.objects : null
  const plan = planProject({
    surface: read.result.surface,
    design: buildDesign(read.analysis, NO_EDITS),
    objects: objects?.matches ?? [],
    settings,
  })
  return javaGenerator.generate({ plan, surface: read.result.surface, objects: objects?.file ?? null, settings })
}

const file = (files: GeneratedFile[], name: string) => files.find((item) => item.path.endsWith(`/${name}.java`))!.content

const ORDERS = `package app.repositories;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrderRepository extends JpaRepository<Order, Long> {
    Optional<Order> findByNumber(String number);
}
`

// The same text as the repository: one text has one package
const ORDER = `@Entity
public class Order {
    @Id private Long id;
    private String number;
    public Long getId() { return id; }
    public String getNumber() { return number; }
    public void setNumber(String number) { this.number = number; }
}
`

describe('javaGenerator', () => {
  it('puts the controllers next to the layer of their component', () => {
    expect(controllerPackage('app.services')).toBe('app.controllers')
    expect(controllerPackage('com.example.repository')).toBe('com.example.controller')
    expect(controllerPackage('com.example.shop')).toBe('com.example.shop.controller')
    expect(controllerPackage('')).toBe('')
  })

  it('writes a controller that receives its service and passes each call on', () => {
    const shop = EXAMPLES.find((example) => example.id === 'shop')!
    const files = generate({ text: shop.text, language: 'java', objects: '' })
    expect(files.map((item) => item.path)).toEqual([
      'src/main/java/com/example/shop/controller/ProductController.java',
      'src/main/java/com/example/shop/controller/NotFoundException.java',
      'src/test/java/com/example/shop/controller/ProductControllerTest.java',
    ])
    const controller = file(files, 'ProductController')
    expect(controller).toContain('package com.example.shop.controller;')
    expect(controller).toContain('import com.example.shop.ProductService;')
    expect(controller).toContain('    public ProductController(ProductService productService) {')
    expect(controller).toContain(
      '    public ProductRead create(ProductCreate input) {\n        return productService.createProduct(input);\n    }',
    )
    expect(controller).toContain('    public List<ProductRead> listByCategoryId(Long categoryId) {')
    expect(controller).toContain('    public void archiveProduct(Long id) {\n        productService.archiveProduct(id);\n    }')
    expect(controller).not.toContain('@Component')
  })

  it('registers the controllers in the container the settings choose', () => {
    const shop = EXAMPLES.find((example) => example.id === 'shop')!
    const spring = file(
      generate({ text: shop.text, language: 'java', objects: '' }, { ...DEFAULT_SETTINGS, container: 'spring' }),
      'ProductController',
    )
    expect(spring).toContain('import org.springframework.stereotype.Component;')
    expect(spring).toContain('@Component\npublic class ProductController {')
    const cdi = file(
      generate({ text: shop.text, language: 'java', objects: '' }, { ...DEFAULT_SETTINGS, container: 'cdi' }),
      'ProductController',
    )
    expect(cdi).toContain('@ApplicationScoped\npublic class ProductController {')
    expect(cdi).toContain('    @Inject\n    public ProductController(')
  })

  it('turns an empty Optional into NotFoundException and the entity into its response', () => {
    const files = generate({ text: `${ORDERS}\n${ORDER}`, language: 'java', objects: '' })
    const controller = file(files, 'OrderController')
    expect(controller).toContain('import app.repositories.OrderRepository;')
    expect(controller).toContain(
      [
        '    public OrderResponse get(Long id) {',
        '        return orderRepository.findById(id)',
        '                .map(OrderResponse::from)',
        '                .orElseThrow(() -> new NotFoundException("Order", id));',
      ].join('\n'),
    )
    expect(controller).toContain('        // TODO: there is no service: the checks and the transaction of this write belong in one.')
    expect(controller).toContain(
      '    public List<OrderResponse> list() {\n        return orderRepository.findAll().stream().map(OrderResponse::from).toList();',
    )
    expect(file(files, 'OrderResponse')).toContain(
      'public record OrderResponse(Long id, String number) {\n    /** The response of an Order. */\n    public static OrderResponse from(Order order) {\n        return new OrderResponse(order.getId(), order.getNumber());',
    )
  })

  it("raises the CRUD's own error when it has one, instead of writing another", () => {
    const error =
      'package app.errors;\n\npublic class NotFoundException extends RuntimeException {\n    public NotFoundException(String message) { super(message); }\n}\n'
    const files = generate({ text: `${ORDERS}\n${ORDER}\n${error}`, language: 'java', objects: '' })
    expect(files.some((item) => item.path.endsWith('/controllers/NotFoundException.java'))).toBe(false)
    const controller = file(files, 'OrderController')
    expect(controller).toContain('import app.errors.NotFoundException;')
    expect(controller).toContain('new NotFoundException("No Order has the key " + id)')
  })

  it('builds the entity from the request the user gave, and leaves a TODO for what it lacks', () => {
    const objects = 'package app.api;\n\npublic record CreateOrderRequest(String number, String note) {}\n'
    const controller = file(generate({ text: `${ORDERS}\n${ORDER}`, language: 'java', objects }), 'OrderController')
    expect(controller).toContain('import app.api.CreateOrderRequest;')
    expect(controller).toContain('    public OrderResponse create(CreateOrderRequest request) {')
    expect(controller).toContain('orderRepository.save(toOrder(request))')
    expect(controller).toContain(
      [
        '    private static Order toOrder(CreateOrderRequest request) {',
        '        // TODO: id gets no value: CreateOrderRequest has no field for it.',
        '        Order order = new Order();',
        '        order.setNumber(request.number());',
        '        return order;',
      ].join('\n'),
    )
  })

  it('tests each method over a mock of its component', () => {
    const test = file(generate({ text: `${ORDERS}\n${ORDER}`, language: 'java', objects: '' }), 'OrderControllerTest')
    expect(test).toContain('    private final OrderRepository orderRepository = mock(OrderRepository.class);')
    expect(test).toContain('        when(orderRepository.findById(id)).thenReturn(Optional.empty());')
    expect(test).toContain('        assertThrows(NotFoundException.class, () -> controller.get(id));')
    expect(test).toContain('        when(orderRepository.save(entity)).thenReturn(result);')
  })
})
