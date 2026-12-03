package com.heluo.museum.appointment;

import com.heluo.museum.common.api.ApiResponse;
import com.heluo.museum.common.error.ContentPage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.FutureOrPresent;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminAppointmentController {
    private final AdminAppointmentService service;

    AdminAppointmentController(AdminAppointmentService service) {
        this.service = service;
    }

    @GetMapping("/appointment-slots")
    public ApiResponse<ContentPage<SlotView>> listSlots(@RequestParam(defaultValue = "1") int page,
                                                        @RequestParam(defaultValue = "20") int size,
                                                        @RequestParam(required = false) LocalDate dateFrom,
                                                        @RequestParam(required = false) LocalDate dateTo,
                                                        @RequestParam(required = false) String status) {
        return ApiResponse.ok(service.listSlots(page, size, dateFrom, dateTo, status), "admin-appointment-slots");
    }

    @GetMapping("/appointment-slots/calendar")
    public ApiResponse<CalendarMonthView> slotsCalendar(@RequestParam String month) {
        return ApiResponse.ok(service.slotsCalendar(month), "admin-slots-calendar");
    }

    @PostMapping("/appointment-slots")
    public ApiResponse<SlotView> createSlot(Authentication authentication, @Valid @RequestBody SlotInput body) {
        return ApiResponse.ok(service.createSlot(actorId(authentication), body), "admin-slot-create");
    }

    @PatchMapping("/appointment-slots/{id}")
    public ApiResponse<SlotView> updateSlot(Authentication authentication, @PathVariable long id, @Valid @RequestBody SlotInput body) {
        return ApiResponse.ok(service.updateSlot(actorId(authentication), id, body), "admin-slot-update");
    }

    @PostMapping("/appointment-slots/batch-generate")
    public ApiResponse<BatchGenerateResult> batchGenerateSlots(Authentication authentication,
                                                               @Valid @RequestBody BatchGenerateSlotsInput body) {
        return ApiResponse.ok(service.batchGenerateSlots(actorId(authentication), body), "admin-slot-batch-generate");
    }

    @PostMapping("/appointment-slots/batch-status")
    public ApiResponse<BatchStatusResult> batchUpdateSlotStatus(Authentication authentication,
                                                                @Valid @RequestBody BatchUpdateSlotsInput body) {
        return ApiResponse.ok(service.batchUpdateSlotStatus(actorId(authentication), body), "admin-slot-batch-status");
    }

    @GetMapping("/appointments")
    public ApiResponse<ContentPage<AppointmentController.AppointmentView>> appointments(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) LocalDate visitDate,
            @RequestParam(required = false) LocalDate dateFrom,
            @RequestParam(required = false) LocalDate dateTo) {
        return ApiResponse.ok(
                service.appointments(page, size, status, keyword, visitDate, dateFrom, dateTo),
                "admin-appointments");
    }

    @GetMapping("/appointments/lookup")
    public ApiResponse<AppointmentLookupView> lookupAppointment(@RequestParam String code) {
        return ApiResponse.ok(service.lookupAppointment(code), "admin-appointment-lookup");
    }

    @PostMapping("/appointments/check-in-by-code")
    public ApiResponse<AppointmentController.AppointmentView> checkInByCode(Authentication authentication,
                                                                            @Valid @RequestBody QuickCheckIn body) {
        return ApiResponse.ok(
                service.checkInByCode(actorId(authentication), body.verificationCode()),
                "admin-appointment-check-in-by-code");
    }

    @GetMapping("/appointments/export")
    public ResponseEntity<byte[]> exportAppointmentsCsv(
            Authentication authentication,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) LocalDate visitDate,
            @RequestParam(required = false) LocalDate dateFrom,
            @RequestParam(required = false) LocalDate dateTo) {
        return service.exportAppointmentsCsv(actorId(authentication), status, keyword, visitDate, dateFrom, dateTo);
    }

    @PostMapping("/appointments/{id}/confirm")
    public ApiResponse<AppointmentController.AppointmentView> confirm(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.confirm(actorId(authentication), id), "admin-appointment-confirm");
    }

    @PostMapping("/appointments/{id}/cancel")
    public ApiResponse<AppointmentController.AppointmentView> cancel(Authentication authentication, @PathVariable long id,
                                                                       @Valid @RequestBody AdminCancel body) {
        return ApiResponse.ok(service.cancel(actorId(authentication), id, body), "admin-appointment-cancel");
    }

    @PostMapping("/appointments/{id}/complete")
    public ApiResponse<AppointmentController.AppointmentView> complete(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.complete(actorId(authentication), id), "admin-appointment-complete");
    }

    @PostMapping("/appointments/{id}/check-in")
    public ApiResponse<AppointmentController.AppointmentView> checkIn(Authentication authentication, @PathVariable long id,
                                                                     @Valid @RequestBody CheckIn body) {
        return ApiResponse.ok(
                service.checkIn(actorId(authentication), id, body.verificationCode()),
                "admin-appointment-check-in");
    }

    private static long actorId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    public record SlotView(long id, LocalDate visitDate, LocalTime startTime, LocalTime endTime, int capacity, int reservedPeople, String status) {}
    public record SlotInput(@NotNull @FutureOrPresent LocalDate visitDate, @NotNull LocalTime startTime, @NotNull LocalTime endTime,
                            @Min(1) @Max(500) int capacity, @NotBlank @Pattern(regexp = "OPEN|CLOSED|CANCELLED") String status) {}
    public record TimeWindowInput(@NotNull LocalTime startTime, @NotNull LocalTime endTime) {}
    public record BatchGenerateSlotsInput(@NotNull LocalDate dateFrom, @NotNull LocalDate dateTo, boolean skipMondays,
                                          @Min(1) @Max(500) int capacity, List<TimeWindowInput> windows) {}
    public record BatchGenerateResult(int createdCount, int skippedExistingCount, int skippedMondayCount, int skippedPastCount) {}
    public record BatchUpdateSlotsInput(@NotNull LocalDate dateFrom, @NotNull LocalDate dateTo,
                                        @NotBlank @Pattern(regexp = "OPEN|CLOSED") String status, @Min(1) @Max(500) Integer capacity) {}
    public record BatchStatusResult(int updatedCount, int skippedPastCount, int skippedCapacityConflictCount, int affectedReservedPeople) {}
    public record CalendarDaySummary(LocalDate visitDate, boolean isMonday, int slotCount, int openSlotCount, int closedSlotCount,
                                     int totalCapacity, int reservedPeople, double utilizationRate, List<SlotView> slots) {}
    public record CalendarMonthView(String month, LocalDate startDate, LocalDate endDate, int openDays, int totalSlots,
                                    int totalCapacity, int totalReserved, List<CalendarDaySummary> days) {}
    public record AppointmentLookupView(AppointmentController.AppointmentView appointment, boolean canCheckInNow, String checkInHint) {}
    public record QuickCheckIn(@NotBlank @Pattern(regexp = "[0-9A-Fa-f]{10}") String verificationCode) {}
    public record AdminCancel(@NotBlank @Size(max = 255) String reason) {}
    public record CheckIn(@NotBlank @Pattern(regexp = "[0-9A-Fa-f]{10}") String verificationCode) {}
}
