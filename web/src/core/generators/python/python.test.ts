/**
 * Tests of the Python generator. That the code runs and its tests pass is checked in Docker
 * (verification/); these check what each file says.
 */
import { describe, expect, it } from 'vitest'
import { readSurface } from '../../importers/code/registry.ts'
import { analyzeSurface } from '../../analysis/analyze.ts'
import { buildDesign, NO_EDITS } from '../../design/design.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { generateProject } from '../registry.ts'
import { DEFAULT_SETTINGS } from '../settings.ts'
import { moduleOfFile } from './modules.ts'

const BOOK = `from dataclasses import dataclass


@dataclass
class Book:
    isbn: str
    title: str
`

const REPOSITORY = `from typing import Protocol

from app.books.entities import Book


class BookRepository(Protocol):
    def find_by_isbn(self, isbn: str) -> Book | None: ...

    def list(self, offset: int = 0, limit: int = 50) -> list[Book]: ...
`

const SERVICE = `class BookService:
    async def get_book(self, isbn: str) -> Book | None: ...

    async def archive_book(self, isbn: str) -> None: ...
`

function generate(sources: { name?: string; text: string }[]): GeneratedFile[] {
  const read = readSurface(sources, 'python')
  if (!read.ok) throw new Error('not read')
  const design = buildDesign(analyzeSurface(read.surface), NO_EDITS)
  return generateProject({ surface: read.surface, design, objects: null, settings: DEFAULT_SETTINGS })!.files
}

const file = (files: GeneratedFile[], path: string) => files.find((item) => item.path === path)!.content

describe('pythonGenerator', () => {
  it('names modules after their files', () => {
    expect(moduleOfFile('app/services/product.py')).toBe('app.services.product')
    expect(moduleOfFile('src/shop/__init__.py')).toBe('shop')
  })

  it('writes a controllers package next to the layer of the CRUD', () => {
    const files = generate([
      { name: 'app/books/entities.py', text: BOOK },
      { name: 'app/repositories/book.py', text: REPOSITORY },
    ])
    expect(files.map((item) => item.path)).toEqual([
      'app/controllers/__init__.py',
      'app/controllers/book.py',
      'app/controllers/responses.py',
      'app/controllers/errors.py',
      'tests/test_book_controller.py',
      'controller-contract.json',
      'CONTROLLERS.md',
    ])
    const controller = file(files, 'app/controllers/book.py')
    expect(controller).toContain('from __future__ import annotations')
    expect(controller).toContain('from app.repositories.book import BookRepository')
    expect(controller).toContain(
      '    def __init__(self, book_repository: BookRepository) -> None:\n        self._book_repository = book_repository',
    )
    expect(controller).toContain(
      [
        '        found = self._book_repository.find_by_isbn(isbn)',
        '        if found is None:',
        '            raise NotFoundError("Book", isbn)',
        '        return BookResponse.from_entity(found)',
      ].join('\n'),
    )
    // The defaults of the CRUD are kept, so callers may leave them out as before
    expect(controller).toContain('    def list(self, offset: int = 0, limit: int = 50) -> list[BookResponse]:')
    expect(file(files, 'app/controllers/responses.py')).toContain('        return cls(isbn=book.isbn, title=book.title)')
  })

  it('awaits an asynchronous CRUD and tests it with asyncio.run', () => {
    const files = generate([
      { name: 'app/books/entities.py', text: BOOK },
      { name: 'app/services/book.py', text: SERVICE },
    ])
    const controller = file(files, 'app/controllers/book.py')
    expect(controller).toContain('    async def get(self, isbn: str) -> BookResponse:')
    expect(controller).toContain('        found = await self._book_service.get_book(isbn)')
    expect(controller).toContain('    async def archive_book(self, isbn: str) -> None:\n')
    const test = file(files, 'tests/test_book_controller.py')
    expect(test).toContain('    crud = create_autospec(BookService, instance=True)')
    expect(test).toContain('    with pytest.raises(NotFoundError):\n        asyncio.run(controller.get(isbn))')
  })

  it('leaves the imports it cannot place to the user with a TODO', () => {
    const controller = file(generate([{ text: `${BOOK}\n${REPOSITORY}` }]), 'controllers/book.py')
    // Book is imported where the CRUD imports it from; BookRepository is declared in a text without a file
    expect(controller).toContain('from app.books.entities import Book')
    expect(controller).toContain('# TODO: import BookRepository from the modules that declare them.')
  })
})
