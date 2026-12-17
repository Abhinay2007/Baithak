package com.example.backend.controller;

import com.example.backend.model.Guest;
import com.example.backend.service.GuestService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/guests")
public class GuestController {
    private final GuestService guestService;

    public GuestController(GuestService guestService) {
        this.guestService = guestService;
    }

    @GetMapping
    public List<Guest> getGuests() {
        return guestService.getGuests();
    }

    @PostMapping
    public ResponseEntity<Guest> addGuest(@Valid @RequestBody Guest guest) {
        return ResponseEntity.status(HttpStatus.CREATED).body(guestService.addGuest(guest));
    }
}
