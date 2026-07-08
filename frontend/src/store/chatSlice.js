import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { syncFromAgent } from './interactionSlice';

const API_BASE = 'http://localhost:8000/api';

export const sendChatMessage = createAsyncThunk(
  'chat/sendChatMessage',
  async ({ message, voiceConsent }, { getState, dispatch, rejectWithValue }) => {
    const { chat } = getState();
    const session_id = chat.sessionId;

    try {
      const response = await fetch(`${API_BASE}/agent/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id,
          message,
          voice_consent: voiceConsent
        })
      });

      if (!response.ok) {
        throw new Error('Failed to reach chat assistant');
      }

      const data = await response.json();

      // If the agent extracted data and updated DB/State, sync it with left panel
      if (data.structured_update) {
        dispatch(syncFromAgent(data.structured_update));
      }

      return data; // { reply, structured_update, suggestions }
    } catch (error) {
      return rejectWithValue(error.message);
    }
  }
);

const chatSlice = createSlice({
  name: 'chat',
  initialState: {
    sessionId: Math.random().toString(36).substring(2, 9),
    messages: [
      {
        sender: 'agent',
        text: "Hello! I am your AI Assistant. You can describe your interaction naturally, and I will extract the details to populate the form (e.g. 'Discussed Product A efficacy with Dr. Sharma, positive sentiment, shared invite brochure'). You can also ask Q&A about past logs.",
        timestamp: new Date().toISOString()
      }
    ],
    suggestions: [],
    loading: false,
    error: null,
    voiceConsent: false,
  },
  reducers: {
    setVoiceConsent: (state, action) => {
      state.voiceConsent = action.payload;
    },
    clearSuggestions: (state) => {
      state.suggestions = [];
    },
    addUserMessage: (state, action) => {
      state.messages.push({
        sender: 'user',
        text: action.payload,
        timestamp: new Date().toISOString()
      });
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(sendChatMessage.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(sendChatMessage.fulfilled, (state, action) => {
        state.loading = false;
        state.messages.push({
          sender: 'agent',
          text: action.payload.reply,
          timestamp: new Date().toISOString()
        });
        if (action.payload.suggestions) {
          state.suggestions = action.payload.suggestions;
        }
      })
      .addCase(sendChatMessage.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || 'Failed to send message';
        state.messages.push({
          sender: 'agent',
          text: "⚠️ System Error: I could not contact the server. Please verify your FastAPI backend is running and GROQ_API_KEY is configured in your backend .env.",
          timestamp: new Date().toISOString()
        });
      });
  },
});

export const { setVoiceConsent, clearSuggestions, addUserMessage } = chatSlice.actions;

export default chatSlice.reducer;
