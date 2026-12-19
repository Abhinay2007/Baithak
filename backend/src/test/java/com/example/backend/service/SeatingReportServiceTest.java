package com.example.backend.service;

import com.example.backend.exception.InvalidSeatingRequestException;
import com.example.backend.model.Assignment;
import com.example.backend.model.Guest;
import com.example.backend.model.SeatingReportRequest;
import com.example.backend.model.SolveConstraints;
import com.example.backend.model.Table;
import com.openai.core.JsonValue;
import com.openai.core.http.Headers;
import com.openai.errors.OpenAIServiceException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.metadata.ChatGenerationMetadata;
import org.springframework.ai.chat.metadata.ChatResponseMetadata;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.assertj.core.api.ThrowableAssert.ThrowingCallable;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SeatingReportServiceTest {
    @Mock
    private ObjectProvider<ChatClient.Builder> chatClientBuilder;
    @Mock
    private ChatModel chatModel;

    @Test
    void generateCallsProviderWithSystemPromptAndSerializedPlan() {
        when(chatModel.call(any(Prompt.class))).thenReturn(response("Overview\n\nTable t1", "stop", "20261219_abc"));
        SeatingReportService.ReportResult result = serviceWithChat().generate(sampleRequest());

        assertThat(result.text()).isEqualTo("Overview\n\nTable t1");
        assertThat(result.completionId()).isEqualTo("20261219_abc");

        ArgumentCaptor<Prompt> promptCaptor = ArgumentCaptor.forClass(Prompt.class);
        verify(chatModel).call(promptCaptor.capture());
        Prompt prompt = promptCaptor.getValue();
        assertThat(prompt.getSystemMessage().getText()).contains("seating report");
        assertThat(prompt.getUserMessage().getText())
                .contains("Seating data (JSON):")
                .contains("\"guestId\":\"g1\"")
                .contains("Asha Rao")
                .contains("tableDetails");
    }

    @Test
    void generateDropsUnsafeCompletionId() {
        when(chatModel.call(any(Prompt.class))).thenReturn(response("Report", "stop", "bad id with spaces"));

        SeatingReportService.ReportResult result = serviceWithChat().generate(sampleRequest());

        assertThat(result.completionId()).isNull();
    }

    @Test
    void generateMarksReportTruncatedAtTokenLimit() {
        when(chatModel.call(any(Prompt.class))).thenReturn(response("Partial report", "length", "completion-1"));

        SeatingReportService.ReportResult result = serviceWithChat().generate(sampleRequest());

        assertThat(result.text()).isEqualTo("Partial report\n\nThis report reached the output limit and may be incomplete.");
    }

    @Test
    void generateReportsEmptyOutputAsBadGateway() {
        when(chatModel.call(any(Prompt.class))).thenReturn(response("  ", "stop", "completion-1"));

        assertProviderFailure(() -> serviceWithChat().generate(sampleRequest()),
                HttpStatus.BAD_GATEWAY, "The model returned an empty report.");
    }

    @Test
    void generateReportsTokenLimitBeforeAnyOutput() {
        when(chatModel.call(any(Prompt.class))).thenReturn(response("", "length", "completion-1"));

        assertProviderFailure(() -> serviceWithChat().generate(sampleRequest()),
                HttpStatus.BAD_GATEWAY, "Sarvam reached the output token limit before producing the report.");
    }

    @Test
    void generateMapsUnauthorizedProviderErrorToBadGateway() {
        when(chatModel.call(any(Prompt.class))).thenThrow(providerError(401, "Unauthorized"));

        assertProviderFailure(() -> serviceWithChat().generate(sampleRequest()),
                HttpStatus.BAD_GATEWAY, "Sarvam denied access. Check the Sarvam API key.");
    }

    @Test
    void generateMapsRateLimitToServiceUnavailable() {
        when(chatModel.call(any(Prompt.class))).thenThrow(providerError(429, "Too Many Requests"));

        assertProviderFailure(() -> serviceWithChat().generate(sampleRequest()),
                HttpStatus.SERVICE_UNAVAILABLE, "Sarvam is rate limiting requests. Please try again later.");
    }

    @Test
    void generateIncludesSanitizedProviderDetailForBadRequest() {
        when(chatModel.call(any(Prompt.class))).thenThrow(providerError(400,
                "400: {\"message\":\"Bad field Bearer sk_secret-value\"}"));

        assertProviderFailure(() -> serviceWithChat().generate(sampleRequest()), HttpStatus.BAD_GATEWAY,
                "Sarvam rejected the request. Sarvam says Bad field Bearer [redacted]");
    }

    @Test
    void generateReturnsServiceUnavailableWhenProfileIsDisabled() {
        when(chatClientBuilder.getIfAvailable()).thenReturn(null);
        SeatingReportService service = new SeatingReportService(chatClientBuilder, new ObjectMapper());

        assertProviderFailure(() -> service.generate(sampleRequest()), HttpStatus.SERVICE_UNAVAILABLE,
                "Seating reports are unavailable. Enable the sarvam profile and configure SARVAM_API_KEY.");
    }

    @Test
    void prepareDataRejectsIncompleteRequest() {
        SeatingReportRequest request = new SeatingReportRequest(List.of(), List.of(), List.of(), null, null, null);

        assertThatThrownBy(() -> serviceWithoutChat().generate(request))
                .isInstanceOf(InvalidSeatingRequestException.class)
                .hasMessage("Guests, tables and a complete assignment are required.");
    }

    @Test
    void prepareDataRejectsMissingAssignment() {
        SeatingReportRequest request = new SeatingReportRequest(
                sampleRequest().guests(), sampleRequest().tables(),
                List.of(new Assignment("g1", "t1"), new Assignment("g2", "t1")),
                null, null, null);

        assertThatThrownBy(() -> serviceWithoutChat().generate(request))
                .isInstanceOf(InvalidSeatingRequestException.class)
                .hasMessage("Every guest must have exactly one table assignment.");
    }

    @Test
    void prepareDataRejectsMoveThatDidNotChangeTable() {
        SeatingReportRequest request = new SeatingReportRequest(
                sampleRequest().guests(), sampleRequest().tables(), sampleRequest().assignment(),
                sampleRequest().constraints(), List.of("g1"),
                List.of(new Assignment("g1", "t1"), new Assignment("g2", "t1"), new Assignment("g3", "t2")));

        assertThatThrownBy(() -> serviceWithoutChat().generate(request))
                .isInstanceOf(InvalidSeatingRequestException.class)
                .hasMessage("A moved guest must have changed tables.");
    }

    @Test
    void prepareDataRejectsUnknownZonePreferenceGuest() {
        SeatingReportRequest request = new SeatingReportRequest(
                sampleRequest().guests(), sampleRequest().tables(), sampleRequest().assignment(),
                new SolveConstraints(10, 3, Map.of("ghost", "near-door")), null, null);

        assertThatThrownBy(() -> serviceWithoutChat().generate(request))
                .isInstanceOf(InvalidSeatingRequestException.class)
                .hasMessage("Zone preference references an unknown guest.");
    }

    private SeatingReportService serviceWithChat() {
        when(chatModel.getOptions()).thenReturn(ChatOptions.builder().build());
        when(chatClientBuilder.getIfAvailable()).thenReturn(ChatClient.builder(chatModel));
        return new SeatingReportService(chatClientBuilder, new ObjectMapper());
    }

    private SeatingReportService serviceWithoutChat() {
        return new SeatingReportService(chatClientBuilder, new ObjectMapper());
    }

    private static void assertProviderFailure(ThrowingCallable action, HttpStatus expectedStatus,
                                              String expectedDetail) {
        assertThatThrownBy(action)
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                    assertThat(exception.getStatusCode()).isEqualTo(expectedStatus);
                    assertThat(exception.getReason()).isEqualTo(expectedDetail);
                });
    }

    private static SeatingReportRequest sampleRequest() {
        return new SeatingReportRequest(
                List.of(
                        new Guest("g1", "Asha Rao", "Rao", true, List.of("g2"), List.of("g3"), "near-door"),
                        new Guest("g2", "Vikram Rao", "Rao", false, List.of("g1"), List.of(), null),
                        new Guest("g3", "Meera Shah", "Shah", false, List.of(), List.of("g1"), null)),
                List.of(
                        new Table("t1", 4, "wheelchair-accessible"),
                        new Table("t2", 4, "near-door")),
                List.of(
                        new Assignment("g1", "t1"),
                        new Assignment("g2", "t1"),
                        new Assignment("g3", "t2")),
                new SolveConstraints(10, 3, Map.of("g3", "near-door")),
                null,
                null);
    }

    private static ChatResponse response(String text, String finishReason, String completionId) {
        Generation generation = new Generation(new AssistantMessage(text),
                ChatGenerationMetadata.builder().finishReason(finishReason).build());
        return new ChatResponse(List.of(generation), ChatResponseMetadata.builder().id(completionId).build());
    }

    private static OpenAIServiceException providerError(int status, String message) {
        return new FakeProviderException(status, message);
    }

    private static final class FakeProviderException extends OpenAIServiceException {
        private final int status;

        private FakeProviderException(int status, String message) {
            super(message, null);
            this.status = status;
        }

        @Override
        public int statusCode() {
            return status;
        }

        @Override
        public Headers headers() {
            return null;
        }

        @Override
        public JsonValue body() {
            return null;
        }

        @Override
        public Optional<String> code() {
            return Optional.empty();
        }

        @Override
        public Optional<String> param() {
            return Optional.empty();
        }

        @Override
        public Optional<String> type() {
            return Optional.empty();
        }
    }
}
