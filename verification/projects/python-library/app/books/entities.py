"""The books of a small library."""

from dataclasses import dataclass


@dataclass
class Book:
    isbn: str
    title: str
    author_id: int
    available: bool = True
