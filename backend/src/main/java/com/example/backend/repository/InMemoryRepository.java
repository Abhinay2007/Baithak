package com.example.backend.repository;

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
        guests.add(guest);
        return guest;
    }

    public synchronized List<Table> getTables() {
        return List.copyOf(tables);
    }

    public synchronized Table addTable(Table table) {
        tables.add(table);
        return table;
    }
}
