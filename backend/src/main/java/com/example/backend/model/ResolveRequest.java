package com.example.backend.model;

import java.util.List;

/** Current successful /solve result and the single added or updated guest. */
public record ResolveRequest(List<Assignment> currentAssignment, Guest guest, SolveRequest plan) {
    public ResolveRequest(List<Assignment> currentAssignment, Guest guest) {
        this(currentAssignment, guest, null);
    }
}
