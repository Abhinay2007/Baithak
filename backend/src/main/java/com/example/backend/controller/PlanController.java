package com.example.backend.controller;

import com.example.backend.model.PlanIdResponse;
import com.example.backend.model.SavedPlan;
import com.example.backend.repository.PlanRepository;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class PlanController {
    private final PlanRepository plans;

    public PlanController(PlanRepository plans) {
        this.plans = plans;
    }

    @PostMapping("/plans")
    public PlanIdResponse save(@RequestBody SavedPlan plan) {
        if (plan == null || plan.guests() == null || plan.tables() == null
                || plan.assignment() == null || plan.constraints() == null
                || plan.guests().isEmpty() || plan.assignment().size() != plan.guests().size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A complete solved plan is required.");
        }
        return new PlanIdResponse(plans.save(plan));
    }

    @GetMapping("/plans/{planId}")
    public SavedPlan get(@PathVariable String planId) {
        if (!planId.matches("[A-Za-z0-9]{8}")) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This shared plan was not found.");
        }
        return plans.find(planId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "This shared plan was not found."));
    }
}
