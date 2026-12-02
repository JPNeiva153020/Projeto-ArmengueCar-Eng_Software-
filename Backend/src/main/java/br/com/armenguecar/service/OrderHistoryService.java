package br.com.armenguecar.service;

import br.com.armenguecar.entity.AuditLog;
import br.com.armenguecar.entity.ServiceOrder;
import br.com.armenguecar.repository.AuditLogRepository;
import br.com.armenguecar.repository.ClientRepository;
import br.com.armenguecar.repository.ServiceOrderRepository;
import jakarta.persistence.EntityNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
public class OrderHistoryService {
    private static final Set<String> CLIENT_EVENTS = Set.of(
            "OS_CRIADA", "ETAPA_AVANCADA", "DIAGNOSTICO_CONCLUIDO",
            "ORCAMENTO_PUBLICADO", "ORCAMENTO_APROVADO", "ORCAMENTO_RECUSADO",
            "ORCAMENTO_ALTERACAO_SOLICITADA", "CHECKLIST_APROVADO",
            "RETRABALHO", "ENTREGA_CONFIRMADA");

    private final ServiceOrderRepository orders;
    private final ClientRepository clients;
    private final AuditLogRepository audit;

    public OrderHistoryService(ServiceOrderRepository orders, ClientRepository clients, AuditLogRepository audit) {
        this.orders = orders;
        this.clients = clients;
        this.audit = audit;
    }

    public record Event(Instant at, String action, String title, String detail, String actor) {}
    public record History(String number, String stage, String closedReason, List<Event> events) {}

    @Transactional(readOnly = true)
    public History staff(UUID orderId) {
        return history(find(orderId), false);
    }

    @Transactional(readOnly = true)
    public History client(UUID orderId, UUID userId) {
        ServiceOrder order = find(orderId);
        boolean owns = clients.findByUserId(userId)
                .filter(client -> client.getId().equals(order.getClient().getId())).isPresent();
        if (!owns) throw new EntityNotFoundException("OS não encontrada");
        return history(order, true);
    }

    private ServiceOrder find(UUID orderId) {
        return orders.findById(orderId).orElseThrow(() -> new EntityNotFoundException("OS não encontrada"));
    }

    private History history(ServiceOrder order, boolean forClient) {
        List<AuditLog> logs = audit.findByTargetOrderByCreatedAtAsc(order.getId().toString());
        List<Event> events = new ArrayList<>();
        if (logs.stream().noneMatch(log -> "OS_CRIADA".equals(log.getAction()))) {
            events.add(new Event(order.getCreatedAt(), "OS_CRIADA", "Ordem criada", null, null));
        }
        for (AuditLog log : logs) {
            if (forClient && !CLIENT_EVENTS.contains(log.getAction())) continue;
            events.add(new Event(log.getCreatedAt(), log.getAction(), title(log.getAction()),
                    forClient ? ("ETAPA_AVANCADA".equals(log.getAction()) ? log.getDetail() : null) : log.getDetail(),
                    forClient || log.getUser() == null ? null : log.getUser().getName()));
        }
        if (order.getClosedAt() != null && logs.stream().noneMatch(log ->
                "ENTREGA_CONFIRMADA".equals(log.getAction()) || "ORCAMENTO_RECUSADO".equals(log.getAction()))) {
            events.add(new Event(order.getClosedAt(), "OS_ENCERRADA", "Ordem encerrada", null, null));
        }
        events.sort(Comparator.comparing(Event::at).thenComparing(Event::action));
        return new History(order.getNumber(), order.getStage().name(), order.getClosedReason(), events);
    }

    private String title(String action) {
        return switch (action) {
            case "OS_CRIADA" -> "Ordem criada";
            case "ETAPA_AVANCADA" -> "Etapa atualizada";
            case "DIAGNOSTICO_CONCLUIDO" -> "Diagnóstico concluído";
            case "ORCAMENTO_PUBLICADO" -> "Orçamento publicado";
            case "ORCAMENTO_APROVADO" -> "Orçamento aprovado";
            case "ORCAMENTO_RECUSADO" -> "Orçamento recusado";
            case "ORCAMENTO_ALTERACAO_SOLICITADA" -> "Alteração solicitada no orçamento";
            case "CHECKLIST_APROVADO" -> "Controle de qualidade aprovado";
            case "RETRABALHO" -> "Retorno para retrabalho";
            case "ENTREGA_CONFIRMADA" -> "Entrega confirmada";
            case "ETAPA_INICIADA" -> "Etapa iniciada";
            case "ETAPA_FINISH" -> "Etapa concluída";
            case "ITEM_PREVISTO_CRIADO" -> "Item previsto criado";
            default -> action.replace('_', ' ').toLowerCase(java.util.Locale.forLanguageTag("pt-BR"));
        };
    }
}
