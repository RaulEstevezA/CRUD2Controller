/**
 * Tests of the analysis of a whole surface and of the count of what waits for the user.
 */
import { describe, expect, it } from 'vitest'
import { readSurface } from '../importers/code/registry.ts'
import { analyzeSurface } from './analyze.ts'

describe('analyzeSurface', () => {
  it('analyses every component and counts what waits for review', () => {
    const result = readSurface(
      [
        {
          text: `class ProductService:
    def get_product(self, product_id): ...
    def list_products(self) -> list[Product]: ...
    def publish(self, product_id: int) -> None: ...

class InvoiceService:
    def create_invoice(self, data: InvoiceCreate) -> Invoice: ...
`,
        },
      ],
      'python',
    )
    if (!result.ok) throw new Error('not read')
    const analysis = analyzeSurface(result.surface)
    expect(analysis.components.map(({ component, resource }) => [component.name, resource?.name, resource?.confidence])).toEqual([
      ['ProductService', 'Product', 'review'],
      ['InvoiceService', 'Invoice', 'review'],
    ])
    // Both resources were only named, and get_product has no types
    expect(analysis.pending).toBe(3)
  })
})
