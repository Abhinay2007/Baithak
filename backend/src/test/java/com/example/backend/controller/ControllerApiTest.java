package com.example.backend.controller;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ControllerApiTest {
    @Autowired
    private MockMvc mockMvc;

    @Test
    void postGuestRejectsBlankId() throws Exception {
        mockMvc.perform(post("/guests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id":" ","name":"Test Guest","household":"Test family",
                                 "wheelchairAccess":false,"mustSitWith":[],"avoid":[]}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("id")));
    }

    @Test
    void postGuestCreatesThenRejectsDuplicateId() throws Exception {
        String body = """
                {"id":"api-test-guest","name":"Test Guest","household":"Test family",
                 "wheelchairAccess":false,"mustSitWith":[],"avoid":[]}
                """;
        mockMvc.perform(post("/guests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("api-test-guest"));

        mockMvc.perform(post("/guests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Guest id already exists: api-test-guest"));
    }

    @Test
    void postTableRejectsNegativeCapacity() throws Exception {
        mockMvc.perform(post("/tables")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id":"api-test-negative-table","capacity":-1,"zoneTag":"warm"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("capacity")));
    }

    @Test
    void postTableCreatesThenRejectsDuplicateId() throws Exception {
        String body = """
                {"id":"api-test-table","capacity":6,"zoneTag":"warm"}
                """;
        mockMvc.perform(post("/tables")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("api-test-table"));

        mockMvc.perform(post("/tables")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Table id already exists: api-test-table"));
    }

    @Test
    void corsAllowsConfiguredFrontendOrigin() throws Exception {
        mockMvc.perform(get("/guests").header("Origin", "http://localhost:5173"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
    }

    @Test
    void corsRejectsUnconfiguredOrigin() throws Exception {
        mockMvc.perform(get("/guests").header("Origin", "http://evil.example"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    @Test
    void solveValidationErrorUsesProblemDetail() throws Exception {
        mockMvc.perform(post("/solve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Request must include guest and table lists"));
    }

    @Test
    void resolveBeforeSolveReturnsConflict() throws Exception {
        mockMvc.perform(post("/resolve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentAssignment":[],"guest":{"id":"late","name":"Late Guest",
                                 "household":"Family","wheelchairAccess":false,
                                 "mustSitWith":[],"avoid":[]}}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value(
                        "POST /solve must succeed before POST /resolve can be used"));
    }
}
