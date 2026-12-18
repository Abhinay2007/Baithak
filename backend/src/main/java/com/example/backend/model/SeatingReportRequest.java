package com.example.backend.model;

import java.util.List;

/** A snapshot of a solved plan. A non-null moved list identifies a resolve result. */
public record SeatingReportRequest(
        List<Guest> guests,
        List<Table> tables,
        List<Assignment> assignment,
        SolveConstraints constraints,
        List<String> moved,
        List<Assignment> previousAssignment
) {}
