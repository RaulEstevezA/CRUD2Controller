/**
 * Tests of the PHP generator. That the code runs and its tests pass is checked in Docker (verification/);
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

const BOOK = `<?php
namespace App\\Entities;

class Book
{
    public ?int $id = null;
    public string $title = '';
}
`

const REPOSITORY = `<?php
namespace App\\Repositories;

use App\\Entities\\Book;

interface BookRepository
{
    public function findById(int $id): ?Book;

    /** @return list<Book> */
    public function listAll(int $limit = 50): array;
}
`

function generate(settings: GenerationSettings = DEFAULT_SETTINGS): GeneratedFile[] {
  const read = readSurface(
    [
      { name: 'src/Entities/Book.php', text: BOOK },
      { name: 'src/Repositories/BookRepository.php', text: REPOSITORY },
    ],
    'php',
  )
  if (!read.ok) throw new Error('not read')
  const design = buildDesign(analyzeSurface(read.surface), NO_EDITS)
  return generateProject({ surface: read.surface, design, objects: null, settings })!.files
}

const file = (files: GeneratedFile[], path: string) => files.find((item) => item.path === path)!.content

describe('phpGenerator', () => {
  it('puts the controllers in a namespace next to the layer of their component', () => {
    expect(controllerNamespace('App\\Services')).toBe('App\\Controllers')
    expect(controllerNamespace('App\\Service')).toBe('App\\Controller')
    expect(controllerNamespace('App')).toBe('App\\Controllers')
  })

  it('writes a final controller with the repository as a promoted property', () => {
    const files = generate()
    expect(files.map((item) => item.path)).toEqual([
      'src/Controllers/BookController.php',
      'src/Controllers/BookResponse.php',
      'src/Controllers/NotFoundException.php',
      'tests/Controllers/BookControllerTest.php',
      'controller-contract.json',
      'CONTROLLERS.md',
    ])
    const controller = file(files, 'src/Controllers/BookController.php')
    expect(controller).toContain('namespace App\\Controllers;\n\nuse App\\Entities\\Book;\nuse App\\Repositories\\BookRepository;')
    expect(controller).toContain('    public function __construct(private readonly BookRepository $bookRepository)')
    expect(controller).toContain("        $found = $this->bookRepository->findById($id) ?? throw new NotFoundException('Book', $id);")
    expect(controller).toContain('     * @return list<BookResponse>\n     */\n    public function list(int $limit = 50): array')
    expect(controller).toContain('        return array_map(BookResponse::fromEntity(...), $this->bookRepository->listAll($limit));')
    expect(file(files, 'src/Controllers/BookResponse.php')).toContain(
      '        return new self(\n            id: $book->id,\n            title: $book->title,\n        );',
    )
  })

  it('registers the controllers in Laravel or Symfony when the settings say so', () => {
    const laravel = file(generate({ ...DEFAULT_SETTINGS, container: 'laravel' }), 'src/Controllers/ControllerServiceProvider.php')
    expect(laravel).toContain('        $this->app->scoped(BookController::class);')
    const symfony = file(generate({ ...DEFAULT_SETTINGS, container: 'symfony' }), 'config/controllers.yaml')
    expect(symfony).toContain("    App\\Controllers\\:\n        resource: '../src/Controllers/'")
  })

  it('tests the controller over a mock of the interface', () => {
    const test = file(generate(), 'tests/Controllers/BookControllerTest.php')
    expect(test).toContain('final class BookControllerTest extends TestCase')
    expect(test).toContain("        $crud->expects($this->once())->method('findById')->with($id)->willReturn(new Book());")
    expect(test).toContain('        $this->expectException(NotFoundException::class);')
  })
})
