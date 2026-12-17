package com.example.backend.model;

import java.util.List;

public record SolveRequest(
        List<Guest> guests,
        List<Table> tables,
        SolveConstraints constraints
) {}
