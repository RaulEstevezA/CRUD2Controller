package com.example.orders.api;

import java.math.BigDecimal;

public record CreateOrderRequest(String number, Long customerId, BigDecimal total) {}
