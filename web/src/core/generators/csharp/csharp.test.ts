/**
 * Tests of the C# generator. That the code builds and its tests pass is checked in Docker (verification/);
 * these check what each file says.
 */
import { describe, expect, it } from 'vitest'
import { analyzeSurface } from '../../analysis/analyze.ts'
import { buildDesign, NO_EDITS } from '../../design/design.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { readSurface } from '../../importers/code/registry.ts'
import { generateProject } from '../registry.ts'
import { DEFAULT_SETTINGS, type GenerationSettings } from '../settings.ts'
import { controllerNamespace } from './index.ts'

const ORDER = `namespace Shop.Entities;

public class Order
{
    public Guid Id { get; set; }
    public string Number { get; set; } = "";
}
`

const SERVICE = `using Shop.Entities;

namespace Shop.Services;

public interface IOrderService
{
    Task<Order?> FindByIdAsync(Guid id);
    Order Create(Order order);
}
`

function generate(settings: GenerationSettings = DEFAULT_SETTINGS): GeneratedFile[] {
  const read = readSurface(
    [
      { name: 'src/Shop/Entities/Order.cs', text: ORDER },
      { name: 'src/Shop/Services/IOrderService.cs', text: SERVICE },
    ],
    'csharp',
  )
  if (!read.ok) throw new Error('not read')
  const design = buildDesign(analyzeSurface(read.surface), NO_EDITS)
  return generateProject({ surface: read.surface, design, objects: null, settings })!.files
}

const file = (files: GeneratedFile[], path: string) => files.find((item) => item.path === path)!.content

describe('csharpGenerator', () => {
  it('puts the controllers in a namespace next to the layer of their component', () => {
    expect(controllerNamespace('App.Services')).toBe('App.Controllers')
    expect(controllerNamespace('Shop')).toBe('Shop.Controllers')
  })

  it('writes a controller that awaits the CRUD, with Async names, and turns null into NotFoundException', () => {
    const files = generate()
    expect(files.map((item) => item.path)).toEqual([
      'src/Shop/Controllers/OrderController.cs',
      'src/Shop/Controllers/OrderResponse.cs',
      'src/Shop/Controllers/NotFoundException.cs',
      'tests/Shop.Tests/Controllers/OrderControllerTests.cs',
      'controller-contract.json',
      'CONTROLLERS.md',
    ])
    const controller = file(files, 'src/Shop/Controllers/OrderController.cs')
    expect(controller).toContain('using Shop.Services;\n\nnamespace Shop.Controllers;')
    expect(controller).toContain(
      '    public OrderController(IOrderService orderService)\n    {\n        _orderService = orderService;\n    }',
    )
    expect(controller).toContain(
      '    public async Task<OrderResponse> GetAsync(Guid id)\n    {\n        var found = await _orderService.FindByIdAsync(id) ?? throw new NotFoundException("Order", id);',
    )
    expect(controller).toContain(
      '    public OrderResponse Create(Order order)\n    {\n        return OrderResponse.From(_orderService.Create(order));',
    )
    expect(file(files, 'src/Shop/Controllers/OrderResponse.cs')).toContain(
      'public sealed record OrderResponse(Guid Id, string Number)\n{\n    /// <summary>The response of an Order.</summary>\n    public static OrderResponse From(Order order)\n    {\n        return new(order.Id, order.Number);',
    )
  })

  it('registers the controllers in ASP.NET Core when the settings say so', () => {
    const registration = file(generate({ ...DEFAULT_SETTINGS, container: 'aspnet' }), 'src/Shop/Controllers/ControllerRegistration.cs')
    expect(registration).toContain('    public static IServiceCollection AddControllerLayer(this IServiceCollection services)')
    expect(registration).toContain('        services.AddScoped<OrderController>();')
  })

  it('tests the controller over a substitute of the interface', () => {
    const test = file(generate(), 'tests/Shop.Tests/Controllers/OrderControllerTests.cs')
    expect(test).toContain('    private readonly IOrderService crud = Substitute.For<IOrderService>();')
    expect(test).toContain(
      '        crud.FindByIdAsync(id).Returns((Order?)null);\n        await Assert.ThrowsAsync<NotFoundException>(() => controller.GetAsync(id));',
    )
  })
})
