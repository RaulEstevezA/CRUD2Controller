package com.example.orders.api;

import com.example.orders.Order;

public final class OrderMapper {

    private OrderMapper() {
    }

    public static Order toOrder(CreateOrderRequest source) {
        if (source == null) {
            return null;
        }
        Order target = new Order();
        target.setNumber(source.number());
        target.setCustomerId(source.customerId());
        target.setTotal(source.total());
        return target;
    }

    public static OrderResponse toOrderResponse(Order source) {
        if (source == null) {
            return null;
        }
        return new OrderResponse(source.getId(), source.getNumber(), source.getTotal(), "open");
    }
}
