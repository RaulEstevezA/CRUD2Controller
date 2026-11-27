"""What the API takes and gives of the books."""

from dataclasses import dataclass


@dataclass(frozen=True)
class CreateBookRequest:
    isbn: str
    title: str
    author_id: int


@dataclass(frozen=True)
class BookResponse:
    isbn: str
    title: str
    available: bool
    cover_url: str | None
