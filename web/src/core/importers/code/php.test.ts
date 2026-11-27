/**
 * Tests of the PHP reader over code written as real projects write it: Doctrine entities with attributes,
 * Eloquent models, backed enums, readonly DTOs and Symfony and Laravel services.
 */
import { describe, expect, it } from 'vitest'
import type { CodeFile } from '../../code/declarations.ts'
import { phpReader } from './php.ts'

function read(text: string): CodeFile {
  const result = phpReader.read(text)
  if (!result.ok) throw new Error(`Not read: ${result.error.code}`)
  return result.file
}

const ENTITY = `<?php

declare(strict_types=1);

namespace App\\Entity;

use App\\Repository\\ProductRepository;
use Doctrine\\ORM\\Mapping as ORM;
use Symfony\\Component\\Validator\\Constraints\\{Length, NotBlank};

/**
 * A product of the catalogue.
 */
#[ORM\\Entity(repositoryClass: ProductRepository::class)]
#[ORM\\Table(name: 'products')]
class Product extends BaseEntity implements \\JsonSerializable, Auditable
{
    use Timestamps;

    public const MAX_TAGS = 10;

    #[ORM\\Id, ORM\\GeneratedValue, ORM\\Column]
    private ?int $id = null;

    #[ORM\\Column(length: 40, unique: true)]
    #[NotBlank, Length(max: 40)]
    private string $sku;

    private ?Status $status = Status::Draft;

    protected $legacy, $other = [];

    public function getId(): ?int
    {
        return $this->id;
    }
}

enum Status: string
{
    case Draft = 'draft';
    case Published = 'published';

    public function label(): string { return ucfirst($this->value); }
}
`

describe('phpReader', () => {
  it('reads the namespace and every kind of use', () => {
    const file = read(ENTITY)
    expect(file.module).toBe('App\\Entity')
    expect(file.imports).toEqual([
      'App\\Repository\\ProductRepository',
      'Doctrine\\ORM\\Mapping',
      'Symfony\\Component\\Validator\\Constraints\\Length',
      'Symfony\\Component\\Validator\\Constraints\\NotBlank',
    ])
  })

  it('reads classes with attributes, parents, properties and constants', () => {
    const [product] = read(ENTITY).types
    expect(product).toMatchObject({ name: 'Product', kind: 'class', doc: 'A product of the catalogue.' })
    expect(product.annotations).toEqual([
      { name: 'ORM\\Entity', args: 'repositoryClass: ProductRepository::class' },
      { name: 'ORM\\Table', args: "name: 'products'" },
    ])
    expect(product.supertypes.map((type) => type.name)).toEqual(['BaseEntity', '\\JsonSerializable', 'Auditable'])
    expect(product.fields.map((field) => [field.name, field.typeText, field.static])).toEqual([
      ['MAX_TAGS', '', true],
      ['id', '?int', false],
      ['sku', 'string', false],
      ['status', '?Status', false],
      ['legacy', '', false],
      ['other', '', false],
    ])
    expect(product.fields[2].annotations.map((annotation) => annotation.name)).toEqual(['ORM\\Column', 'NotBlank', 'Length'])
    expect(product.fields[1].type).toEqual({ name: 'int', args: [], nullable: true })
  })

  it('reads backed enums with their cases', () => {
    const [, status] = read(ENTITY).types
    expect(status).toMatchObject({ name: 'Status', kind: 'enum', enumValues: ['Draft', 'Published'] })
  })

  it('reads interfaces, abstract classes, traits and readonly classes', () => {
    const file = read(`<?php
interface ProductRepositoryInterface extends ObjectRepository {}
abstract class Repository {}
trait Timestamps { private ?\\DateTimeImmutable $createdAt = null; }
final readonly class ProductCreate { public function __construct(public string $sku) {} }`)
    expect(file.types.map((type) => [type.name, type.kind, type.abstract])).toEqual([
      ['ProductRepositoryInterface', 'interface', false],
      ['Repository', 'class', true],
      ['Timestamps', 'class', false],
      ['ProductCreate', 'class', false],
    ])
    expect(file.types[2].fields[0]).toMatchObject({ name: 'createdAt', typeText: '?\\DateTimeImmutable' })
  })

  it('says why a text cannot be read', () => {
    expect(phpReader.read('')).toEqual({ ok: false, error: { code: 'empty' } })
    expect(phpReader.read('<?php\necho "hello";')).toEqual({ ok: false, error: { code: 'noTypes' } })
  })

  it('recognizes PHP among other languages', () => {
    expect(phpReader.detect(ENTITY)).toBeGreaterThan(0.9)
    expect(phpReader.detect('namespace Shop;\npublic class Product { public int Id { get; set; } }')).toBe(0)
  })
})
