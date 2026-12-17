package com.example.backend.repository;

import com.example.backend.exception.InvalidSeatingRequestException;
import com.example.backend.exception.SeatingConflictException;
import com.example.backend.model.Guest;
import com.example.backend.model.Table;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;

@Repository
public class InMemoryRepository {
    private final List<Guest> guests = new ArrayList<>();
    private final List<Table> tables = new ArrayList<>();

    public synchronized List<Guest> getGuests() {
        return List.copyOf(guests);
    }

    public synchronized Guest addGuest(Guest guest) {
        if (guest == null || guest.id() == null || guest.id().isBlank()) {
            throw new InvalidSeatingRequestException("Guest must have a non-empty id");
        }
        if (guests.stream().anyMatch(existing -> existing.id().equals(guest.id()))) {
            throw new SeatingConflictException("Guest id already exists: " + guest.id());
        }
        guests.add(guest);
        return guest;
    }

    public synchronized List<Table> getTables() {
        return List.copyOf(tables);
    }

    public synchronized Table addTable(Table table) {
        if (table == null || table.id() == null || table.id().isBlank()) {
            throw new InvalidSeatingRequestException("Table must have a non-empty id");
        }
        if (table.capacity() < 0) {
            throw new InvalidSeatingRequestException("Table capacity cannot be negative: " + table.id());
        }
        if (tables.stream().anyMatch(existing -> existing.id().equals(table.id()))) {
            throw new SeatingConflictException("Table id already exists: " + table.id());
        }
        tables.add(table);
        return table;
    }
}
