/**
 * Tests of the TypeScript vocabulary: custom TypeORM repositories inherit its operations, awaited.
 */
import { describe, expect, it } from 'vitest'
import { typescriptReader } from '../../importers/code/typescript.ts'
import { buildSurface } from '../build.ts'
import { TYPESCRIPT_VOCABULARY } from './typescript.ts'

function surface(text: string) {
  const result = typescriptReader.read(text)
  if (!result.ok) throw new Error(result.error.code)
  return buildSurface([result.file], TYPESCRIPT_VOCABULARY)
}

describe('TYPESCRIPT_VOCABULARY', () => {
  it('gives a custom TypeORM repository the operations of Repository, awaited', () => {
    const [users] = surface(
      'export class UserRepository extends Repository<User> { findByEmail(email: string): Promise<User | null> { return this.findOneBy({ email }) } }',
    ).components
    expect(users).toMatchObject({ role: 'repository', signal: { kind: 'framework', base: 'Repository' } })
    const findOneBy = users.operations.find((operation) => operation.name === 'findOneBy')
    expect(findOneBy).toMatchObject({ origin: 'inherited', returnsText: 'Promise<User | null>', async: true })
    expect(users.operations[0]).toMatchObject({ name: 'findByEmail', origin: 'declared' })
  })

  it('takes NestJS services by their name, as @Injectable() marks every provider', () => {
    const { components } = surface(
      '@Injectable()\nexport class ProductService { constructor(private readonly products: Repository<Product>) {} }',
    )
    expect(components).toEqual([
      expect.objectContaining({ name: 'ProductService', role: 'service', signal: { kind: 'name', suffix: 'Service' } }),
    ])
  })
})
