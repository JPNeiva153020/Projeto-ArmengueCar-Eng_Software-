package br.com.armenguecar;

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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:order_history;MODE=PostgreSQL;NON_KEYWORDS=VALUE;DB_CLOSE_DELAY=-1",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
@ActiveProfiles("dev")
@AutoConfigureMockMvc
@Transactional
class OrderHistoryTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    private String login(String email, String password) throws Exception {
        String body = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", password))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(body).get("token").asText();
    }

    @Test
    void staffSeesOperationalEventsAndClientSeesOnlyOwnPublicTimeline() throws Exception {
        String admin = login("paula@armenguecar.local", "1234");
        String manager = login("cristina@armenguecar.local", "1234");
        String outsider = login("eduardo@armenguecar.local", "1234");
        String createdClient = mvc.perform(post("/api/clients/with-account").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                                "name", "Cliente Histórico", "phone", "79999999999", "email", "historico@demo.local",
                                "password", "senha-123", "plate", "HIS1A23", "vehicle", "Carro teste"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String clientId = json.readTree(createdClient).get("id").asText();
        String client = login("historico@demo.local", "senha-123");
        String vehicles = mvc.perform(get("/api/vehicles").header("Authorization", manager))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String vehicleId = null;
        for (var vehicle : json.readTree(vehicles)) {
            if (clientId.equals(vehicle.get("client").get("id").asText())) {
                vehicleId = vehicle.get("id").asText();
                break;
            }
        }
        org.junit.jupiter.api.Assertions.assertNotNull(vehicleId);
        String order = mvc.perform(post("/api/orders").header("Authorization", manager)
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                                "vehicleId", vehicleId, "problem", "Reparo"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String id = json.readTree(order).get("id").asText();
        mvc.perform(patch("/api/orders/{id}/advance", id).header("Authorization", manager))
                .andExpect(status().isOk()).andExpect(jsonPath("$.stage").value("DIAGNOSTICO"));

        mvc.perform(get("/api/orders/{id}/history", id).header("Authorization", manager))
                .andExpect(status().isOk()).andExpect(jsonPath("$.events.length()").value(2))
                .andExpect(jsonPath("$.events[0].action").value("OS_CRIADA"))
                .andExpect(jsonPath("$.events[1].action").value("ETAPA_AVANCADA"))
                .andExpect(jsonPath("$.events[1].detail").value("DIAGNOSTICO"))
                .andExpect(jsonPath("$.events[1].actor").value("Cristina Ferraz"));
        mvc.perform(get("/api/portal/orders/{id}/history", id).header("Authorization", client))
                .andExpect(status().isOk()).andExpect(jsonPath("$.events.length()").value(2))
                .andExpect(jsonPath("$.events[1].actor").doesNotExist())
                .andExpect(jsonPath("$.events[1].detail").value("DIAGNOSTICO"));
        mvc.perform(get("/api/portal/orders/{id}/history", id).header("Authorization", outsider))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/orders/{id}/history", id).header("Authorization", client))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/portal/orders/{id}/history", id).header("Authorization", manager))
                .andExpect(status().isForbidden());
    }
}
