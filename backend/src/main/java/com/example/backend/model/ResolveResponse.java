package com.example.backend.model;

import java.util.List;

public record ResolveResponse(List<Assignment> assignment, List<String> moved) {}
