/**
 * Tests of the Python reader over code written as real projects write it: dataclasses and Pydantic models,
 * enums, protocols and abstract repositories, SQLAlchemy and Django models.
 */
import { describe, expect, it } from 'vitest'
import type { CodeFile } from '../../code/declarations.ts'
import { pythonReader } from './python.ts'

function read(text: string): CodeFile {
  const result = pythonReader.read(text)
  if (!result.ok) throw new Error(`Not read: ${result.error.code}`)
  return result.file
}

const MODELS = `from dataclasses import dataclass, field
from enum import Enum
import typing

from pydantic import BaseModel, Field


class Status(str, Enum):
    DRAFT = "draft"
    PUBLISHED = "published"


@dataclass(frozen=True)
class ProductCreate:
    """What a new product needs."""

    sku: str
    price: Decimal
    tags: list[str] = field(default_factory=list)
    MAX_TAGS: typing.ClassVar[int] = 10


class ProductRead(BaseModel):
    id: int
    sku: str = Field(max_length=40)
    status: Status | None = None

    class Config:
        from_attributes = True
`

describe('pythonReader', () => {
  it('reads the imported modules', () => {
    expect(read(MODELS).imports).toEqual(['dataclasses', 'enum', 'typing', 'pydantic'])
  })

  it('reads enums, dataclasses and Pydantic models with their fields', () => {
    const [status, create, read_, config] = read(MODELS).types
    expect(status).toMatchObject({ name: 'Status', kind: 'enum', enumValues: ['DRAFT', 'PUBLISHED'] })
    expect(create).toMatchObject({
      kind: 'class',
      doc: 'What a new product needs.',
      annotations: [{ name: 'dataclass', args: 'frozen=True' }],
    })
    expect(create.fields.map((item) => [item.name, item.typeText, item.static])).toEqual([
      ['sku', 'str', false],
      ['price', 'Decimal', false],
      ['tags', 'list[str]', false],
      ['MAX_TAGS', 'typing.ClassVar[int]', true],
    ])
    expect(read_.supertypes).toEqual([{ name: 'BaseModel', args: [] }])
    expect(read_.fields.map((item) => [item.name, item.typeText])).toEqual([
      ['id', 'int'],
      ['sku', 'str'],
      ['status', 'Status | None'],
    ])
    expect(config).toMatchObject({ name: 'Config', outer: 'ProductRead', fields: [{ name: 'from_attributes', typeText: '' }] })
  })

  it('reads protocols and abstract classes as interfaces, with their type parameters', () => {
    const [repository, base, generic] = read(`
class ProductRepository(Protocol):
    pass

class Repository(ABC, Generic[T, ID]):
    pass

class Store[T]:
    pass
`).types
    expect(repository).toMatchObject({ kind: 'interface', abstract: false })
    expect(base).toMatchObject({ kind: 'interface', abstract: true, typeParameters: ['T', 'ID'] })
    expect(generic.typeParameters).toEqual(['T'])
  })

  it('reads model fields declared without annotations, as Django writes them', () => {
    const [product] = read(`
class Product(models.Model):
    sku = models.CharField(max_length=40, unique=True)
    price = models.DecimalField(max_digits=10, decimal_places=2)
`).types
    expect(product.supertypes).toEqual([{ name: 'models.Model', args: [] }])
    expect(product.fields.map((item) => [item.name, item.typeText])).toEqual([
      ['sku', ''],
      ['price', ''],
    ])
  })

  it('says why a text cannot be read', () => {
    expect(pythonReader.read('')).toEqual({ ok: false, error: { code: 'empty' } })
    expect(pythonReader.read('answer = 42')).toEqual({ ok: false, error: { code: 'noTypes' } })
    expect(pythonReader.read('class A:\n    name = "open\n')).toMatchObject({ ok: false, error: { code: 'unterminatedString', line: 2 } })
  })

  it('recognizes Python among other languages', () => {
    expect(pythonReader.detect(MODELS)).toBeGreaterThan(0.9)
    expect(pythonReader.detect('export class ProductService {\n  list(): Promise<void> {}\n}')).toBe(0)
    expect(pythonReader.detect('public interface ProductRepository {}')).toBe(0)
  })
})
