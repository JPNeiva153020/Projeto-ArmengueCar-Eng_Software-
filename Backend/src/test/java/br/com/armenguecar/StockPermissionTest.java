package br.com.armenguecar;

import br.com.armenguecar.repository.StockItemRepository;
import br.com.armenguecar.repository.StockMovementRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:stock_permissions;MODE=PostgreSQL;NON_KEYWORDS=VALUE;DB_CLOSE_DELAY=-1",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
@ActiveProfiles("dev")
@AutoConfigureMockMvc
@Transactional
class StockPermissionTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired StockItemRepository stock;
    @Autowired StockMovementRepository movements;

    private String login(String email) throws Exception {
        var response = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", "1234"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(response).get("token").asText();
    }

    @Test
    void mechanicCanInspectButCannotBypassRestockOrChangeStock() throws Exception {
        String mechanic = login("marcos@armenguecar.local");
        String manager = login("cristina@armenguecar.local");
        String client = login("eduardo@armenguecar.local");
        var item = stock.findByNameIgnoreCase("Tinta PU Branco").orElseThrow();
        double before = item.getQuantity();
        long movementCount = movements.count();
        String movement = json.writeValueAsString(Map.of("itemName", item.getName(), "unit", item.getUnit(),
                "quantity", 3, "type", "ENTRADA"));
        String altered = json.writeValueAsString(Map.of("name", item.getName(), "code", item.getCode(),
                "quantity", before + 3, "reorderPoint", item.getReorderPoint(), "unit", item.getUnit()));

        mvc.perform(get("/api/stock").header("Authorization", mechanic)).andExpect(status().isOk());
        mvc.perform(get("/api/stock").header("Authorization", client)).andExpect(status().isForbidden());
        mvc.perform(post("/api/stock/movements").header("Authorization", mechanic)
                .contentType(MediaType.APPLICATION_JSON).content(movement)).andExpect(status().isForbidden());
        mvc.perform(put("/api/stock/{id}", item.getId()).header("Authorization", mechanic)
                .contentType(MediaType.APPLICATION_JSON).content(altered)).andExpect(status().isForbidden());
        mvc.perform(get("/api/stock/restock-requests").header("Authorization", mechanic))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/stock/{id}", item.getId()).header("Authorization", manager)
                .contentType(MediaType.APPLICATION_JSON).content(altered)).andExpect(status().isBadRequest());
        assertEquals(before, stock.findById(item.getId()).orElseThrow().getQuantity());
        assertEquals(movementCount, movements.count());

        String metadata = json.writeValueAsString(Map.of("name", item.getName(), "code", item.getCode(),
                "quantity", before, "reorderPoint", item.getReorderPoint() + 1, "unit", item.getUnit()));
        mvc.perform(put("/api/stock/{id}", item.getId()).header("Authorization", manager)
                .contentType(MediaType.APPLICATION_JSON).content(metadata)).andExpect(status().isOk());
        mvc.perform(post("/api/stock/movements").header("Authorization", manager)
                .contentType(MediaType.APPLICATION_JSON).content(movement)).andExpect(status().isOk());
        assertEquals(before + 3, stock.findById(item.getId()).orElseThrow().getQuantity());
        assertEquals(movementCount + 1, movements.count());
        mvc.perform(get("/api/audit").header("Authorization", login("paula@armenguecar.local")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.action == 'ESTOQUE_MOVIMENTADO')]").isNotEmpty())
                .andExpect(jsonPath("$[?(@.action == 'ESTOQUE_CADASTRO_ATUALIZADO')]").isNotEmpty());
    }

    @Test
    void clientMechanicAndManagerCannotCrossAdministrativeBoundaries() throws Exception {
        String client = login("eduardo@armenguecar.local");
        String mechanic = login("marcos@armenguecar.local");
        String manager = login("cristina@armenguecar.local");
        String admin = login("paula@armenguecar.local");
        String orderId = json.readTree(mvc.perform(get("/api/orders").header("Authorization", manager))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get(0).get("id").asText();

        mvc.perform(patch("/api/orders/{id}/advance", orderId).header("Authorization", client))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/orders/{id}/diagnosis", orderId).header("Authorization", client)
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/portal/orders").header("Authorization", mechanic))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/orders/{id}/budgets", orderId).header("Authorization", mechanic))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/orders/{id}/delivery", orderId).header("Authorization", mechanic)
                .contentType(MediaType.APPLICATION_JSON).content("{\"items\":[]}"))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/audit").header("Authorization", manager))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/users").header("Authorization", manager))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/audit").header("Authorization", admin)).andExpect(status().isOk());
    }
}
