package br.com.armenguecar.controller;

import br.com.armenguecar.entity.ExecutionStep;
import br.com.armenguecar.entity.ServiceOrder;
import br.com.armenguecar.enums.OrderStage;
import br.com.armenguecar.repository.ExecutionStepRepository;
import br.com.armenguecar.repository.ServiceOrderRepository;
import br.com.armenguecar.repository.UserRepository;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@RestController
public class OperationsReportController {
    private final ServiceOrderRepository orders;
    private final ExecutionStepRepository steps;
    private final UserRepository users;

    public OperationsReportController(ServiceOrderRepository orders, ExecutionStepRepository steps, UserRepository users) {
        this.orders = orders;
        this.steps = steps;
        this.users = users;
    }

    public record StageLoad(String stage, long count, long oldestOrderDays) {}
    public record StaffWork(UUID userId, String name, long completedSteps, long activeMinutes, long activeMillis) {}
    public record OperationsReport(long activeOrders, long waitingOrders, long completedSteps,
                                   long activeMinutes, List<StageLoad> stages, List<StaffWork> staff) {}

    @GetMapping("/api/reports/operations")
    @PreAuthorize("hasAnyRole('GERENTE','ADMIN')")
    public OperationsReport operations(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        if (from != null && to != null && from.isAfter(to))
            throw new IllegalArgumentException("A data inicial deve ser anterior ou igual à final");
        Instant now = Instant.now();
        List<ServiceOrder> active = orders.findAll().stream().filter(order -> order.getClosedAt() == null).toList();
        List<StageLoad> stages = Arrays.stream(OrderStage.values()).map(stage -> {
            List<ServiceOrder> matching = active.stream().filter(order -> order.getStage() == stage).toList();
            long oldest = matching.stream().map(ServiceOrder::getCreatedAt).min(Comparator.naturalOrder())
                    .map(created -> Math.max(0, Duration.between(created, now).toDays())).orElse(0L);
            return new StageLoad(stage.name(), matching.size(), oldest);
        }).toList();
        ZoneId zone = ZoneId.systemDefault();
        List<ExecutionStep> completed = steps.findAll().stream()
                .filter(step -> "CONCLUIDA".equals(step.getStatus()) && step.getEndedAt() != null)
                .filter(step -> {
                    LocalDate day = step.getEndedAt().atZone(zone).toLocalDate();
                    return (from == null || !day.isBefore(from)) && (to == null || !day.isAfter(to));
                }).toList();
        Map<UUID, String> names = users.findAll().stream()
                .collect(Collectors.toMap(user -> user.getId(), user -> user.getName()));
        List<StaffWork> staff = completed.stream().collect(Collectors.groupingBy(ExecutionStep::getStartedBy))
                .entrySet().stream().map(entry -> {
                    long millis = entry.getValue().stream().mapToLong(ExecutionStep::getActiveMillis).sum();
                    return new StaffWork(entry.getKey(), names.getOrDefault(entry.getKey(), "Usuário indisponível"),
                            entry.getValue().size(), millis / 60_000, millis);
                }).sorted(Comparator.comparingLong(StaffWork::activeMillis).reversed()
                        .thenComparing(StaffWork::name)).toList();
        long totalMillis = completed.stream().mapToLong(ExecutionStep::getActiveMillis).sum();
        long waiting = active.stream().filter(order -> order.getStage() == OrderStage.AGUARDANDO_APROVACAO
                || order.getStage() == OrderStage.AGUARDANDO_PECAS
                || order.getStage() == OrderStage.AGUARDANDO_INICIO).count();
        return new OperationsReport(active.size(), waiting, completed.size(), totalMillis / 60_000, stages, staff);
    }
}
