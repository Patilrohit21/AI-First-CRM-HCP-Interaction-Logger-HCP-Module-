import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

const API_BASE = 'http://localhost:8000/api';

const getInitialFormState = () => ({
  hcp_id: '',
  type: 'Meeting',
  datetime: new Date().toISOString().slice(0, 16), // Format: YYYY-MM-DDTHH:MM
  attendees: [],
  topics: '',
  sentiment: 'Neutral',
  outcomes: '',
  follow_up_actions: '',
  material_ids: [],
  samples: [], // array of { sample_id: number, name: string, quantity: number }
});

export const fetchInteractions = createAsyncThunk(
  'interaction/fetchInteractions',
  async () => {
    const response = await fetch(`${API_BASE}/interactions`);
    if (!response.ok) throw new Error('Failed to fetch interactions');
    return await response.json();
  }
);

export const saveInteraction = createAsyncThunk(
  'interaction/saveInteraction',
  async (formData, { rejectWithValue }) => {
    try {
      const response = await fetch(`${API_BASE}/interactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hcp_id: parseInt(formData.hcp_id),
          type: formData.type,
          datetime: new Date(formData.datetime).toISOString(),
          attendees: formData.attendees,
          topics: formData.topics,
          sentiment: formData.sentiment,
          outcomes: formData.outcomes,
          follow_up_actions: formData.follow_up_actions,
          material_ids: formData.material_ids.map(Number),
          samples: formData.samples.map(s => ({
            sample_id: parseInt(s.sample_id),
            quantity: parseInt(s.quantity)
          }))
        })
      });
      if (!response.ok) {
        const err = await response.json();
        return rejectWithValue(err.detail || 'Failed to save interaction');
      }
      return await response.json();
    } catch (error) {
      return rejectWithValue(error.message);
    }
  }
);

const interactionSlice = createSlice({
  name: 'interaction',
  initialState: {
    form: getInitialFormState(),
    history: [],
    loading: false,
    error: null,
    saveSuccess: false,
  },
  reducers: {
    updateFormField: (state, action) => {
      const { field, value } = action.payload;
      state.form[field] = value;
    },
    addAttendee: (state, action) => {
      if (action.payload && !state.form.attendees.includes(action.payload)) {
        state.form.attendees.push(action.payload);
      }
    },
    removeAttendee: (state, action) => {
      state.form.attendees = state.form.attendees.filter(name => name !== action.payload);
    },
    addMaterial: (state, action) => {
      const id = action.payload;
      if (!state.form.material_ids.includes(id)) {
        state.form.material_ids.push(id);
      }
    },
    removeMaterial: (state, action) => {
      state.form.material_ids = state.form.material_ids.filter(id => id !== action.payload);
    },
    addSample: (state, action) => {
      const { sample_id, name, quantity } = action.payload;
      const exists = state.form.samples.find(s => s.sample_id === sample_id);
      if (!exists) {
        state.form.samples.push({ sample_id, name, quantity });
      }
    },
    removeSample: (state, action) => {
      state.form.samples = state.form.samples.filter(s => s.sample_id !== action.payload);
    },
    updateSampleQty: (state, action) => {
      const { sample_id, quantity } = action.payload;
      const item = state.form.samples.find(s => s.sample_id === sample_id);
      if (item) {
        item.quantity = Math.max(1, quantity);
      }
    },
    resetForm: (state) => {
      state.form = getInitialFormState();
      state.saveSuccess = false;
      state.error = null;
    },
    syncFromAgent: (state, action) => {
      const data = action.payload;
      if (!data) return;

      if (data.hcp_id) state.form.hcp_id = data.hcp_id;
      if (data.type) state.form.type = data.type;
      if (data.datetime) {
        try {
          state.form.datetime = data.datetime.slice(0, 16);
        } catch {}
      }
      if (data.attendees) state.form.attendees = data.attendees;
      if (data.topics) state.form.topics = data.topics;
      if (data.sentiment) state.form.sentiment = data.sentiment;
      if (data.outcomes) state.form.outcomes = data.outcomes;
      if (data.follow_up_actions) state.form.follow_up_actions = data.follow_up_actions;
      if (data.material_ids) state.form.material_ids = data.material_ids;
      if (data.samples) {
        state.form.samples = data.samples.map(s => ({
          sample_id: s.sample_id,
          name: s.name,
          quantity: s.quantity
        }));
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchInteractions.pending, (state) => { state.loading = true; })
      .addCase(fetchInteractions.fulfilled, (state, action) => {
        state.loading = false;
        state.history = action.payload;
      })
      .addCase(fetchInteractions.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message;
      })
      .addCase(saveInteraction.pending, (state) => {
        state.loading = true;
        state.saveSuccess = false;
        state.error = null;
      })
      .addCase(saveInteraction.fulfilled, (state, action) => {
        state.loading = false;
        state.saveSuccess = true;
        state.history.unshift(action.payload);
        state.form = getInitialFormState(); // reset form on successful save
      })
      .addCase(saveInteraction.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || 'Failed to submit';
      });
  },
});

export const {
  updateFormField,
  addAttendee,
  removeAttendee,
  addMaterial,
  removeMaterial,
  addSample,
  removeSample,
  updateSampleQty,
  resetForm,
  syncFromAgent,
} = interactionSlice.actions;

export default interactionSlice.reducer;
