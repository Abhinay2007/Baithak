package com.example.backend.exception;

public class SolverUnavailableException extends RuntimeException {
    public SolverUnavailableException(String message) {
        super(message);
    }
}
