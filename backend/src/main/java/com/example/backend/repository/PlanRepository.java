package com.example.backend.repository;

import com.example.backend.model.SavedPlan;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Map;
import java.util.Optional;

@Repository
public class PlanRepository {
    private static final Logger log = LoggerFactory.getLogger(PlanRepository.class);
    private static final String TABLE_NAME = "saved_plans";
    private static final String ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    private static final int ID_LENGTH = 8;
    private static final int MAX_ATTEMPTS = 5;
    private static final int MAX_STATE_BYTES = 390 * 1024;

    private final RestClient client;
    private final ObjectMapper mapper;
    private final String serviceRoleKey;
    private final boolean configured;
    private final SecureRandom random = new SecureRandom();

    public PlanRepository(RestClient.Builder restClientBuilder, ObjectMapper mapper,
                          @Value("${app.supabase.url:}") String supabaseUrl,
                          @Value("${app.supabase.service-role-key:}") String serviceRoleKey) {
        this.configured = supabaseUrl != null && !supabaseUrl.isBlank()
                && serviceRoleKey != null && !serviceRoleKey.isBlank();
        this.client = configured
                ? restClientBuilder.baseUrl(supabaseUrl.replaceAll("/$", "") + "/rest/v1").build()
                : restClientBuilder.build();
        this.mapper = mapper;
        this.serviceRoleKey = serviceRoleKey;
    }

    public String save(SavedPlan plan) {
        ensureConfigured();
        String state = mapper.writeValueAsString(plan);
        if (state.getBytes(StandardCharsets.UTF_8).length > MAX_STATE_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "This plan is too large to save.");
        }
        for (int attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            String id = newId();
            try {
                client.post().uri("/{table}", TABLE_NAME)
                        .headers(this::addAuthHeaders)
                        .header("Prefer", "return=minimal")
                        .body(Map.of("plan_id", id, "state", plan))
                        .retrieve().toBodilessEntity();
                return id;
            } catch (RestClientResponseException exception) {
                if (exception.getStatusCode().value() == 409) continue;
                throw unavailable("save", exception);
            } catch (RestClientException exception) {
                throw unavailable("save", exception);
            }
        }
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Could not generate a unique plan link. Try again.");
    }

    public Optional<SavedPlan> find(String id) {
        ensureConfigured();
        try {
            JsonNode response = client.get()
                    .uri(uriBuilder -> uriBuilder.path("/{table}").queryParam("select", "state")
                            .queryParam("plan_id", "eq." + id).build(TABLE_NAME))
                    .headers(this::addAuthHeaders)
                    .retrieve().body(JsonNode.class);
            if (response == null || !response.isArray() || response.isEmpty()) return Optional.empty();
            return Optional.of(mapper.readValue(response.get(0).get("state").toString(), SavedPlan.class));
        } catch (RestClientException exception) {
            throw unavailable("read", exception);
        }
    }

    private void addAuthHeaders(HttpHeaders headers) {
        headers.set("apikey", serviceRoleKey);
        headers.setBearerAuth(serviceRoleKey);
        headers.set("Content-Type", "application/json");
    }

    private void ensureConfigured() {
        if (!configured) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the backend environment.");
        }
    }

    private String newId() {
        StringBuilder id = new StringBuilder(ID_LENGTH);
        for (int i = 0; i < ID_LENGTH; i++) id.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        return id.toString();
    }

    private ResponseStatusException unavailable(String action, RuntimeException exception) {
        log.error("Supabase could not {} a saved plan: {}", action, exception.getMessage(), exception);
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                "Could not access saved plans. Check the Supabase configuration and try again.", exception);
    }
}
