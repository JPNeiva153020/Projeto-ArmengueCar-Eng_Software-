package br.com.armenguecar.repository;

import br.com.armenguecar.entity.AuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AuditLogRepository extends JpaRepository<AuditLog, UUID> {
    List<AuditLog> findByTargetOrderByCreatedAtAsc(String target);
}
