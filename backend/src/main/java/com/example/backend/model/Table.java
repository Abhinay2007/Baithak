package com.example.backend.model;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record Table(
        @NotBlank String id,
        @Min(0) int capacity,
        @NotBlank String zoneTag
) {}
