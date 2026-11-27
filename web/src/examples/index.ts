/**
 * Built-in examples, with invented data (personal_web_style UX_GUIDE.md, "Ejemplo incluido"). Each one shows
 * what the tool does with a kind of input; they are also test fixtures.
 */
import type { LanguageId } from '../core/surface/types.ts'

export interface Example {
  id: 'shop' | 'library'
  language: LanguageId
  text: string
  /** Outside objects the controllers take and return (decision 7), when the example shows them */
  objects?: string
}

export type ExampleId = Example['id']

/** A shop in Java: a Spring Data repository, a hand-written service with DTOs and an operation of its own. */
const SHOP = `package com.example.shop;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;

@Entity
public class Product {
    @Id @GeneratedValue private Long id;
    private String sku;
    private String name;
    private BigDecimal price;
    private Long categoryId;
}

public record ProductCreate(String sku, String name, BigDecimal price, Long categoryId) {}

public record ProductRead(Long id, String sku, String name, BigDecimal price) {}

public interface ProductRepository extends JpaRepository<Product, Long> {
    Optional<Product> findBySku(String sku);
    List<Product> findByCategoryId(Long categoryId);
}

@Service
public class ProductService {
    private final ProductRepository products;

    public ProductService(ProductRepository products) {
        this.products = products;
    }

    public ProductRead createProduct(ProductCreate input) { return null; }

    public ProductRead getProduct(Long id) throws ProductNotFoundException { return null; }

    public List<ProductRead> listProductsByCategoryId(Long categoryId) { return List.of(); }

    public ProductRead updatePrice(Long id, BigDecimal price) { return null; }

    public void deleteProduct(Long id) {}

    /** Hides the product from the catalogue without deleting it. */
    public void archiveProduct(Long id) {}
}
`

/** The shop's outside objects: a request that matches the entity, and a response with a field it lacks. */
const SHOP_OBJECTS = `public record CreateProductRequest(String sku, String name, BigDecimal price, Long categoryId) {}

public record ProductResponse(Long id, String sku, String name, BigDecimal price, String displayPrice) {}
`

/** A library in Python, written without type hints in places: the reading asks for review there. */
const LIBRARY = `from dataclasses import dataclass
from typing import Protocol


@dataclass
class Book:
    isbn: str
    title: str
    author_id: int
    available: bool = True


class BookRepository(Protocol):
    def find_by_isbn(self, isbn: str) -> Book | None: ...
    def list_by_author_id(self, author_id: int) -> list[Book]: ...
    def save(self, book: Book) -> Book: ...


class LoanService:
    def __init__(self, books: BookRepository) -> None:
        self._books = books

    def get_loan(self, loan_id):
        ...

    def list_loans(self, member_id: int) -> list["Loan"]:
        ...

    def lend_book(self, isbn: str, member_id: int) -> "Loan":
        ...

    def return_book(self, loan_id: int) -> None:
        ...
`

export const EXAMPLES: readonly Example[] = [
  { id: 'shop', language: 'java', text: SHOP, objects: SHOP_OBJECTS },
  { id: 'library', language: 'python', text: LIBRARY },
]
