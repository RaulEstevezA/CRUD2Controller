/**
 * Tests of the controller design: defaults, edits and what stays pending.
 */
import { describe, expect, it } from 'vitest'
import { analyzeSurface } from '../analysis/analyze.ts'
import { readSurface } from '../importers/code/registry.ts'
import { buildDesign, confirmResource, editOperation, NO_EDITS } from './design.ts'

function analysis(text: string, language: 'java' | 'python') {
  const result = readSurface([{ text }], language)
  if (!result.ok) throw new Error('not read')
  return analyzeSurface(result.surface)
}

const REPOSITORY =
  '@Entity class Product { @Id Long id; }\ninterface ProductRepository extends JpaRepository<Product, Long> { Optional<Product> findBySku(String sku); }'

describe('buildDesign', () => {
  it('includes the declared operations and one inherited operation of each basic kind', () => {
    const [repository] = buildDesign(analysis(REPOSITORY, 'java'), NO_EDITS).components
    const included = repository.operations.filter((operation) => operation.included).map((operation) => operation.id)
    expect(included.sort()).toEqual(['deleteById(Long)', 'findAll()', 'findById(Long)', 'findBySku(String)', 'save(Product)'])
  })

  it('counts what waits for the user, and stops counting what they confirm or leave out', () => {
    const library = analysis(
      'class LoanService:\n    def get_loan(self, loan_id): ...\n    def lend_book(self, isbn: str) -> Loan: ...\n',
      'python',
    )
    const start = buildDesign(library, NO_EDITS)
    // The resource Loan is only named, and get_loan has no types
    expect(start.pending).toBe(2)
    const confirmed = buildDesign(library, editOperation(NO_EDITS, 'LoanService', 'get_loan(loan_id)', { confirmed: true }))
    expect(confirmed.pending).toBe(1)
    expect(confirmed.components[0].operations[0]).toMatchObject({ state: 'manual', edited: true })
    const leftOut = buildDesign(library, editOperation(NO_EDITS, 'LoanService', 'get_loan(loan_id)', { included: false }))
    expect(leftOut.pending).toBe(1)
  })

  it('changes the kind of an operation and marks it as the user’s', () => {
    const library = analysis('class LoanService:\n    def lend_book(self, isbn: str) -> Loan: ...\n', 'python')
    const design = buildDesign(library, editOperation(NO_EDITS, 'LoanService', 'lend_book(str)', { kind: 'create' }))
    expect(design.components[0].operations[0]).toMatchObject({ kind: 'create', state: 'manual', edited: true })
    expect(design.edited).toBe(true)
  })

  it('keeps the parameter types in the id, so overloads are edited apart', () => {
    const [repository] = buildDesign(analysis(REPOSITORY, 'java'), NO_EDITS).components
    expect(
      repository.operations.filter((operation) => operation.analysis.operation.name === 'findAll').map((operation) => operation.id),
    ).toEqual(['findAll()', 'findAll(Sort)', 'findAll(Pageable)'])
  })

  it('stops counting a resource in review once the user confirms it', () => {
    const library = analysis('class LoanService:\n    def lend_book(self, isbn: str) -> Loan: ...\n', 'python')
    expect(buildDesign(library, NO_EDITS).pending).toBe(1)
    const design = buildDesign(library, confirmResource(NO_EDITS, 'LoanService'))
    expect([design.pending, design.components[0].resourceState, design.edited]).toEqual([0, 'manual', true])
  })
})
