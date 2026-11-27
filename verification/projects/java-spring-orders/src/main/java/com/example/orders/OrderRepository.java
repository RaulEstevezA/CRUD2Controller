package com.example.orders;

import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrderRepository extends JpaRepository<Order, Long> {
    Optional<Order> findByNumber(String number);

    List<Order> findByCustomerId(Long customerId);

    Page<Order> searchByCustomerId(Long customerId, Pageable pageable);
}
