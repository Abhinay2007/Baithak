package com.example.backend.service;

import com.example.backend.model.Guest;
import com.example.backend.repository.InMemoryRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class GuestService {
    private final InMemoryRepository repository;

    public GuestService(InMemoryRepository repository) {
        this.repository = repository;
    }

    public List<Guest> getGuests() {
        return repository.getGuests();
    }

    public Guest addGuest(Guest guest) {
        return repository.addGuest(guest);
    }
}
