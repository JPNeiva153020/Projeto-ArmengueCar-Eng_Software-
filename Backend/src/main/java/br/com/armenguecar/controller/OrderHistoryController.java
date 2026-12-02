package br.com.armenguecar.controller;

import br.com.armenguecar.entity.User;
import br.com.armenguecar.service.OrderHistoryService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
public class OrderHistoryController {
    private final OrderHistoryService history;

    public OrderHistoryController(OrderHistoryService history) {
        this.history = history;
    }

    @GetMapping("/api/orders/{orderId}/history")
    @PreAuthorize("hasAnyRole('GERENTE','MECANICO','ADMIN')")
    public OrderHistoryService.History staff(@PathVariable UUID orderId) {
        return history.staff(orderId);
    }

    @GetMapping("/api/portal/orders/{orderId}/history")
    @PreAuthorize("hasRole('CLIENTE')")
    public OrderHistoryService.History client(@PathVariable UUID orderId, Authentication authentication) {
        return history.client(orderId, ((User) authentication.getPrincipal()).getId());
    }
}
