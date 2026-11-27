namespace Shop.Api;

public record CreateOrderRequest(Guid CustomerId, string Number);
