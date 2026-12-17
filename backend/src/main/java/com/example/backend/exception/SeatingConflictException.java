package com.example.backend.exception;

public class SeatingConflictException extends RuntimeException {
    public SeatingConflictException(String message) {
        super(message);
    }
}
