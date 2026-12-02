package br.com.armenguecar.controller;

import br.com.armenguecar.dto.OrderDtos.ChecklistRequest;
import br.com.armenguecar.dto.OrderDtos.CreateOrderRequest;
import br.com.armenguecar.dto.OrderDtos.DecisionRequest;
import br.com.armenguecar.dto.OrderDtos.UpdateBudgetRequest;
import br.com.armenguecar.entity.ServiceOrder;
import br.com.armenguecar.service.OrderService;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/orders")
public class OrderController {

    private final OrderService orderService;

    public OrderController(OrderService orderService) {
        this.orderService = orderService;
    }

    @GetMapping
    public List<ServiceOrder> list() {
        return orderService.list();
    }

    @GetMapping("/{id}")
    public ServiceOrder get(@PathVariable UUID id) {
        return orderService.get(id);
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('GERENTE', 'MECANICO', 'ADMIN')")
    public ServiceOrder create(@Valid @RequestBody CreateOrderRequest request, org.springframework.security.core.Authentication auth) {
        return orderService.create(request, ((br.com.armenguecar.entity.User) auth.getPrincipal()).getId());
    }

    @PatchMapping("/{id}/advance")
    public ServiceOrder advance(@PathVariable UUID id, org.springframework.security.core.Authentication auth) {
        return orderService.advance(id, ((br.com.armenguecar.entity.User) auth.getPrincipal()).getId());
    }

    @PatchMapping("/{id}/retreat")
    public ServiceOrder retreat(@PathVariable UUID id) {
        return orderService.retreat(id);
    }

    @PatchMapping("/{id}/budget")
    public ServiceOrder updateBudget(
            @PathVariable UUID id,
            @Valid @RequestBody UpdateBudgetRequest request
    ) {
        return orderService.updateBudget(id, request);
    }

    @PatchMapping("/{id}/decision")
    public ServiceOrder decide(
            @PathVariable UUID id,
            @Valid @RequestBody DecisionRequest request
    ) {
        return orderService.decide(id, request);
    }

    public record ReworkRequest(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=1000) String reason) {}

    @PostMapping("/{id}/rework")
    @PreAuthorize("hasAnyRole('GERENTE', 'MECANICO', 'ADMIN')")
    public ServiceOrder rework(@PathVariable UUID id, @Valid @RequestBody ReworkRequest request,
                               org.springframework.security.core.Authentication auth) {
        return orderService.rework(id, request.reason(), ((br.com.armenguecar.entity.User) auth.getPrincipal()).getId());
    }

    @PatchMapping("/{id}/checklist")
    public ServiceOrder updateChecklist(
            @PathVariable UUID id,
            @Valid @RequestBody ChecklistRequest request,
            org.springframework.security.core.Authentication auth
    ) {
        return orderService.updateChecklist(id, request, ((br.com.armenguecar.entity.User) auth.getPrincipal()).getId());
    }

    @PostMapping("/{id}/deliver")
    public ServiceOrder deliver(@PathVariable UUID id) {
        return orderService.deliver(id);
    }

}
