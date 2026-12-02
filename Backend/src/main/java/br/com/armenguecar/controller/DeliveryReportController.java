package br.com.armenguecar.controller;

import br.com.armenguecar.entity.ServiceOrder;
import br.com.armenguecar.repository.ServiceOrderRepository;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@RestController
public class DeliveryReportController {
    private final ServiceOrderRepository orders;

    public DeliveryReportController(ServiceOrderRepository orders) {
        this.orders = orders;
    }

    public record DeliveredOrder(UUID id, String number, String plate, String vehicle,
                                 String client, Instant deliveredAt, BigDecimal budgetValue) {}
    public record DeliveryReport(int count, BigDecimal totalBudget, BigDecimal averageBudget,
                                 List<DeliveredOrder> orders) {}

    @GetMapping("/api/reports/deliveries")
    @PreAuthorize("hasAnyRole('GERENTE','ADMIN')")
    public DeliveryReport deliveries(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        if (from != null && to != null && from.isAfter(to))
            throw new IllegalArgumentException("A data inicial deve ser anterior ou igual à final");
        ZoneId zone = ZoneId.systemDefault();
        List<DeliveredOrder> delivered = orders.findAll().stream()
                .filter(order -> order.getClosedAt() != null && "ENTREGA".equals(order.getClosedReason()))
                .filter(order -> {
                    LocalDate date = order.getClosedAt().atZone(zone).toLocalDate();
                    return (from == null || !date.isBefore(from)) && (to == null || !date.isAfter(to));
                })
                .sorted(Comparator.comparing(ServiceOrder::getClosedAt).reversed())
                .map(order -> new DeliveredOrder(order.getId(), order.getNumber(), order.getPlate(),
                        order.getVehicle(), order.getClient().getName(), order.getClosedAt(),
                        BigDecimal.valueOf(order.getValue()).setScale(2, RoundingMode.HALF_UP)))
                .toList();
        BigDecimal total = delivered.stream().map(DeliveredOrder::budgetValue)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
        BigDecimal average = delivered.isEmpty() ? BigDecimal.ZERO.setScale(2)
                : total.divide(BigDecimal.valueOf(delivered.size()), 2, RoundingMode.HALF_UP);
        return new DeliveryReport(delivered.size(), total, average, delivered);
    }
}
