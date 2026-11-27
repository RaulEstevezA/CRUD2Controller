"""Where the books are kept: any storage that offers these operations."""

from typing import Protocol

from app.books.entities import Book


class BookRepository(Protocol):
    def find_by_isbn(self, isbn: str) -> Book | None: ...

    def list_by_author_id(self, author_id: int) -> list[Book]: ...

    def save(self, book: Book) -> Book: ...

    def delete(self, isbn: str) -> None: ...
