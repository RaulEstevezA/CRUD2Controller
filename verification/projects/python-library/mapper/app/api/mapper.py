from app.api.schemas import BookResponse, CreateBookRequest
from app.books.entities import Book


def map_create_book_request_to_book(source: CreateBookRequest) -> Book:
    return Book(isbn=source.isbn, title=source.title, author_id=source.author_id)


def map_book_to_book_response(source: Book) -> BookResponse:
    return BookResponse(isbn=source.isbn, title=source.title, available=source.available, cover_url=None)
