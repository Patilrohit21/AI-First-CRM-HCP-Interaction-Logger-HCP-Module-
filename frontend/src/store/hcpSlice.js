import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

const API_BASE = 'http://localhost:8000/api';

export const fetchHCPs = createAsyncThunk('hcp/fetchHCPs', async (search = '') => {
  const response = await fetch(`${API_BASE}/hcps?search=${encodeURIComponent(search)}`);
  if (!response.ok) throw new Error('Failed to fetch HCPs');
  return await response.json();
});

export const fetchMaterials = createAsyncThunk('hcp/fetchMaterials', async (search = '') => {
  const response = await fetch(`${API_BASE}/materials?search=${encodeURIComponent(search)}`);
  if (!response.ok) throw new Error('Failed to fetch materials');
  return await response.json();
});

export const fetchSamples = createAsyncThunk('hcp/fetchSamples', async (search = '') => {
  const response = await fetch(`${API_BASE}/samples?search=${encodeURIComponent(search)}`);
  if (!response.ok) throw new Error('Failed to fetch samples');
  return await response.json();
});

const hcpSlice = createSlice({
  name: 'hcp',
  initialState: {
    hcps: [],
    materials: [],
    samples: [],
    loading: false,
    error: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      // HCPs
      .addCase(fetchHCPs.pending, (state) => { state.loading = true; })
      .addCase(fetchHCPs.fulfilled, (state, action) => {
        state.loading = false;
        state.hcps = action.payload;
      })
      .addCase(fetchHCPs.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message;
      })
      // Materials
      .addCase(fetchMaterials.fulfilled, (state, action) => {
        state.materials = action.payload;
      })
      // Samples
      .addCase(fetchSamples.fulfilled, (state, action) => {
        state.samples = action.payload;
      });
  },
});

export default hcpSlice.reducer;
