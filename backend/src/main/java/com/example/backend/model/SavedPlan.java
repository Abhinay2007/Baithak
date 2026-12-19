package com.example.backend.model;

import java.util.List;

/** The complete planner snapshot returned by the sharing endpoint. */
public record SavedPlan(
        List<Guest> guests,
        List<Table> tables,
        SolveConstraints constraints,
        List<Assignment> assignment,
        List<String> moved,
        List<Assignment> previousAssignment,
        String report
) {}
