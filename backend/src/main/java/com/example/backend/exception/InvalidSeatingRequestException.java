package com.example.backend.exception;

public class InvalidSeatingRequestException extends RuntimeException {
    public InvalidSeatingRequestException(String message) {
        super(message);
    }
}
