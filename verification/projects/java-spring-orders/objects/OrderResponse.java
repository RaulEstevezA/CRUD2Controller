package com.example.orders.api;

import java.math.BigDecimal;

/** What the API shows of an order; status is computed outside the CRUD. */
public record OrderResponse(Long id, String number, BigDecimal total, String status) {}
