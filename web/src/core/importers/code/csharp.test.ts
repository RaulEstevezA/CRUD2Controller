/**
 * Tests of the C# reader over code written as real projects write it: EF Core entities, records as DTOs,
 * repository interfaces and services of ASP.NET Core applications.
 */
import { describe, expect, it } from 'vitest'
import type { CodeFile } from '../../code/declarations.ts'
import { csharpReader } from './csharp.ts'

function read(text: string): CodeFile {
  const result = csharpReader.read(text)
  if (!result.ok) throw new Error(`Not read: ${result.error.code}`)
  return result.file
}

const MODELS = `using System.ComponentModel.DataAnnotations;
using static System.Math;
using Json = System.Text.Json;

namespace Shop.Products;

/// <summary>A product of the catalogue.</summary>
[Table("products")]
public class Product : EntityBase, IAuditable
{
    public const int MaxTags = 10;
    private readonly List<string> _tags = new();

    [Key]
    public int Id { get; set; }

    [Required, MaxLength(40)]
    public string Sku { get; init; } = "";

    public decimal? Price { get; private set; }

    public string Label => $"{Sku} ({Price})";

    public ICollection<Tag> Tags { get; } = new List<Tag>();
}

public record ProductCreate([property: Required] string Sku, decimal Price, IReadOnlyList<string>? Tags = null);

public readonly record struct Money(decimal Amount, string Currency);

public enum Status : byte { Draft = 1, Published, [Obsolete] Archived }
`

describe('csharpReader', () => {
  it('reads the namespace and the usings', () => {
    const file = read(MODELS)
    expect(file.module).toBe('Shop.Products')
    expect(file.imports).toEqual(['System.ComponentModel.DataAnnotations', 'System.Math', 'System.Text.Json'])
  })

  it('reads classes with attributes, base types, properties and fields', () => {
    const [product] = read(MODELS).types
    expect(product).toMatchObject({ name: 'Product', kind: 'class', doc: 'A product of the catalogue.' })
    expect(product.annotations).toEqual([{ name: 'Table', args: '"products"' }])
    expect(product.supertypes.map((type) => type.name)).toEqual(['EntityBase', 'IAuditable'])
    expect(product.fields.map((field) => [field.name, field.typeText, field.static])).toEqual([
      ['MaxTags', 'int', true],
      ['_tags', 'List<string>', false],
      ['Id', 'int', false],
      ['Sku', 'string', false],
      ['Price', 'decimal?', false],
      ['Label', 'string', false],
      ['Tags', 'ICollection<Tag>', false],
    ])
    expect(product.fields[3].annotations).toEqual([{ name: 'Required' }, { name: 'MaxLength', args: '40' }])
    expect(product.fields[4].type).toEqual({ name: 'decimal', args: [], nullable: true })
  })

  it('reads positional records as types whose parameters are their properties', () => {
    const [, create, money] = read(MODELS).types
    expect(create).toMatchObject({ name: 'ProductCreate', kind: 'record' })
    expect(create.fields.map((field) => [field.name, field.typeText])).toEqual([
      ['Sku', 'string'],
      ['Price', 'decimal'],
      ['Tags', 'IReadOnlyList<string>?'],
    ])
    expect(create.fields[0].annotations).toEqual([{ name: 'Required' }])
    expect(money).toMatchObject({ name: 'Money', kind: 'record', fields: [{ name: 'Amount' }, { name: 'Currency' }] })
  })

  it('reads enums, nested types and block namespaces', () => {
    const file = read(`
namespace Shop {
    public class Order<TKey> where TKey : struct {
        public TKey Id { get; set; }
        public enum State { Open, Closed }
    }
}`)
    expect(file.module).toBe('Shop')
    const [order, state] = file.types
    expect(order).toMatchObject({ typeParameters: ['TKey'], fields: [{ name: 'Id' }] })
    expect(state).toMatchObject({ kind: 'enum', outer: 'Order', enumValues: ['Open', 'Closed'] })
    expect(read(MODELS).types[3]).toMatchObject({ name: 'Status', enumValues: ['Draft', 'Published', 'Archived'] })
  })

  it('says why a text cannot be read', () => {
    expect(csharpReader.read('')).toEqual({ ok: false, error: { code: 'empty' } })
    expect(csharpReader.read('using System;')).toEqual({ ok: false, error: { code: 'noTypes' } })
  })

  it('recognizes C# among other languages', () => {
    expect(csharpReader.detect(MODELS)).toBeGreaterThan(0.9)
    expect(csharpReader.detect('package app;\npublic class Product {}')).toBe(0)
    expect(csharpReader.detect('export interface Product { id: number }')).toBe(0)
  })
})
