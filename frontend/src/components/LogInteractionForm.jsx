import React, { useState, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  fetchHCPs,
  fetchMaterials,
  fetchSamples,
} from '../store/hcpSlice';
import {
  updateFormField,
  addAttendee,
  removeAttendee,
  addMaterial,
  removeMaterial,
  addSample,
  removeSample,
  updateSampleQty,
  saveInteraction,
  resetForm,
} from '../store/interactionSlice';
import { sendChatMessage, addUserMessage } from '../store/chatSlice';
import SuggestedFollowUps from './SuggestedFollowUps';
import {
  User,
  Plus,
  X,
  Mic,
  Calendar,
  ClipboardList,
  Smile,
  Loader,
  BookOpen,
  Package,
  CheckCircle,
  FileText,
  AlertTriangle
} from 'lucide-react';

export default function LogInteractionForm() {
  const dispatch = useDispatch();
  const form = useSelector((state) => state.interaction.form);
  const loading = useSelector((state) => state.interaction.loading);
  const saveSuccess = useSelector((state) => state.interaction.saveSuccess);
  const apiError = useSelector((state) => state.interaction.error);

  const hcps = useSelector((state) => state.hcp.hcps);
  const materials = useSelector((state) => state.hcp.materials);
  const samplesList = useSelector((state) => state.hcp.samples);

  // Local autocomplete and UI states
  const [hcpSearch, setHcpSearch] = useState('');
  const [showHcpDropdown, setShowHcpDropdown] = useState(false);
  
  const [materialSearch, setMaterialSearch] = useState('');
  const [showMaterialDropdown, setShowMaterialDropdown] = useState(false);

  const [attendeeInput, setAttendeeInput] = useState('');
  
  const [selectedSampleId, setSelectedSampleId] = useState('');
  const [sampleQty, setSampleQty] = useState(1);

  // Consent & Voice simulation
  const [voiceConsent, setVoiceConsentState] = useState(false);
  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceError, setVoiceError] = useState('');

  const hcpRef = useRef(null);
  const materialRef = useRef(null);

  // Fetch initial autocomplete lists
  useEffect(() => {
    dispatch(fetchHCPs(''));
    dispatch(fetchMaterials(''));
    dispatch(fetchSamples(''));
  }, [dispatch]);

  // Sync autocomplete text input when hcp_id changes (e.g. from chat fill)
  useEffect(() => {
    if (form.hcp_id && hcps.length > 0) {
      const selected = hcps.find(h => h.id === form.hcp_id);
      if (selected) {
        setHcpSearch(selected.name);
      }
    } else if (!form.hcp_id) {
      setHcpSearch('');
    }
  }, [form.hcp_id, hcps]);

  // Close dropdowns on click outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (hcpRef.current && !hcpRef.current.contains(event.target)) {
        setShowHcpDropdown(false);
      }
      if (materialRef.current && !materialRef.current.contains(event.target)) {
        setShowMaterialDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Form Field handlers
  const handleChange = (field, value) => {
    dispatch(updateFormField({ field, value }));
  };

  const handleHcpInput = (e) => {
    const val = e.target.value;
    setHcpSearch(val);
    setShowHcpDropdown(true);
    dispatch(fetchHCPs(val));
    if (!val) {
      handleChange('hcp_id', '');
    }
  };

  const handleSelectHcp = (hcp) => {
    handleChange('hcp_id', hcp.id);
    setHcpSearch(hcp.name);
    setShowHcpDropdown(false);
  };

  const handleMaterialInput = (e) => {
    const val = e.target.value;
    setMaterialSearch(val);
    setShowMaterialDropdown(true);
    dispatch(fetchMaterials(val));
  };

  const handleSelectMaterial = (material) => {
    dispatch(addMaterial(material.id));
    setMaterialSearch('');
    setShowMaterialDropdown(false);
  };

  // Add attendee
  const handleAddAttendee = (e) => {
    if (e.key === 'Enter' || e.type === 'click') {
      e.preventDefault();
      if (attendeeInput.trim()) {
        dispatch(addAttendee(attendeeInput.trim()));
        setAttendeeInput('');
      }
    }
  };

  // Add sample
  const handleAddSample = (e) => {
    e.preventDefault();
    if (!selectedSampleId) return;
    const sample = samplesList.find(s => s.id === parseInt(selectedSampleId));
    if (sample) {
      dispatch(addSample({
        sample_id: sample.id,
        name: sample.name,
        quantity: sampleQty
      }));
      setSelectedSampleId('');
      setSampleQty(1);
    }
  };

  // Voice note simulation templates
  const voiceTemplates = [
    {
      title: "Product A Discussion (Positive)",
      text: "Met with Dr. Jane Doe today. We went over the Product A Phase III trial results. She was very impressed with the lower incidence of side effects compared to competitors. She requested the slides. I'll need to schedule a follow-up call with her next month to check on patient feedback."
    },
    {
      title: "Product B Request (Neutral)",
      text: "Just called Dr. Anita Sharma regarding Product B. She is prescribing it regularly now but asked for updated dosage guidelines for pediatric patients. Sentiment is neutral. Will send her the dosing brochure."
    },
    {
      title: "Conference Feedback (Negative)",
      text: "Had a brief conversation with Dr. John Smith at the conference. He mentioned that competitor products are showing better long-term results, so he was a bit skeptical. He wants to see clinical trial data. I promised to send him the efficacy profile PDF."
    }
  ];

  // Voice Note Submit Handler
  const handleVoiceSubmit = async () => {
    if (!voiceTranscript.trim()) return;
    if (!voiceConsent) {
      setVoiceError("You must check the consent toggle before using the voice assistant.");
      return;
    }
    
    setVoiceLoading(true);
    setVoiceError('');

    try {
      // Simulate speech to text processing, then call LLM summarization
      // In chatSlice, we handle sendChatMessage. We can send a structured request
      const message = `Summarize this voice note transcript: "${voiceTranscript}"`;
      
      // Dispatch user message visually in chat
      dispatch(addUserMessage(`[Voice Note Transcript]: ${voiceTranscript}`));
      
      // Send chat request with consent true
      const result = await dispatch(sendChatMessage({ message, voiceConsent: true })).unwrap();
      
      // Sync topics discussed with summary returned
      if (result.structured_update && result.structured_update.topics) {
        handleChange('topics', result.structured_update.topics);
      } else {
        // If agent responded with raw reply, check if there is a summary
        const summaryMatch = result.reply.replace("Voice Note Summarized:\n", "");
        handleChange('topics', summaryMatch);
      }
      
      setShowVoiceModal(false);
      setVoiceTranscript('');
    } catch (err) {
      setVoiceError(err.message || "Failed to summarize voice note.");
    } finally {
      setVoiceLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.hcp_id) {
      alert("Please select a Healthcare Professional (HCP)");
      return;
    }
    dispatch(saveInteraction(form));
  };

  return (
    <div className="panel-card form-panel animate-fade-in">
      <div className="panel-header">
        <ClipboardList size={22} className="header-icon" />
        <h2>Log HCP Interaction</h2>
      </div>

      <form onSubmit={handleSubmit} className="form-container">
        {saveSuccess && (
          <div className="alert alert-success">
            <CheckCircle size={18} />
            <span>Interaction saved successfully to database! Form reset.</span>
          </div>
        )}

        {apiError && (
          <div className="alert alert-danger">
            <AlertTriangle size={18} />
            <span>Error: {apiError}</span>
          </div>
        )}

        {/* 1. HCP Lookup */}
        <div className="form-group" ref={hcpRef}>
          <label htmlFor="hcp-select">Healthcare Professional (HCP) *</label>
          <div className="input-with-icon">
            <User className="input-icon" size={16} />
            <input
              id="hcp-select"
              type="text"
              placeholder="Search by Doctor Name..."
              value={hcpSearch}
              onChange={handleHcpInput}
              onFocus={() => setShowHcpDropdown(true)}
              autoComplete="off"
              required
            />
          </div>
          {showHcpDropdown && hcps.length > 0 && (
            <ul className="autocomplete-dropdown">
              {hcps.map((hcp) => (
                <li key={hcp.id} onClick={() => handleSelectHcp(hcp)}>
                  <span className="doc-name">{hcp.name}</span>
                  <span className="doc-specialty">{hcp.specialty} • {hcp.hospital}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 2. Interaction Type & Date/Time */}
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="interaction-type">Interaction Type</label>
            <select
              id="interaction-type"
              value={form.type}
              onChange={(e) => handleChange('type', e.target.value)}
            >
              <option value="Meeting">Meeting</option>
              <option value="Call">Call</option>
              <option value="Email">Email</option>
              <option value="Conference">Conference</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="interaction-date">Date & Time</label>
            <div className="input-with-icon">
              <Calendar className="input-icon" size={16} />
              <input
                id="interaction-date"
                type="datetime-local"
                value={form.datetime}
                onChange={(e) => handleChange('datetime', e.target.value)}
                required
              />
            </div>
          </div>
        </div>

        {/* 3. Attendees */}
        <div className="form-group">
          <label>Attendees</label>
          <div className="tag-input-wrapper">
            <input
              type="text"
              placeholder="Add attendee name and press Enter..."
              value={attendeeInput}
              onChange={(e) => setAttendeeInput(e.target.value)}
              onKeyDown={handleAddAttendee}
            />
            <button
              type="button"
              className="btn btn-secondary btn-icon-only"
              onClick={handleAddAttendee}
            >
              <Plus size={16} />
            </button>
          </div>
          {form.attendees.length > 0 && (
            <div className="tags-container">
              {form.attendees.map((name, index) => (
                <span key={index} className="tag-chip">
                  {name}
                  <button type="button" onClick={() => dispatch(removeAttendee(name))}>
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 4. Topics Discussed + Voice Note Button */}
        <div className="form-group">
          <div className="label-with-action">
            <label htmlFor="topics-textarea">Topics Discussed</label>
            <div className="voice-action-group">
              <label className="checkbox-label consent-toggle" title="Consent to voice transcription">
                <input
                  type="checkbox"
                  checked={voiceConsent}
                  onChange={(e) => {
                    setVoiceConsentState(e.target.checked);
                    dispatch(setVoiceConsent(e.target.checked));
                  }}
                />
                <span>Consent Voice</span>
              </label>
              <button
                type="button"
                className={`btn-voice ${voiceConsent ? 'active' : ''}`}
                onClick={() => {
                  if (!voiceConsent) {
                    alert("⚠️ Voice consent is required. Please check the 'Consent Voice' box first.");
                    return;
                  }
                  setShowVoiceModal(true);
                }}
                title={voiceConsent ? "Simulate Voice Note transcription" : "Requires Voice Consent"}
              >
                <Mic size={14} />
                <span>Simulate Mic</span>
              </button>
            </div>
          </div>
          <textarea
            id="topics-textarea"
            rows="3"
            placeholder="Key points discussed during the meeting (clinical profiles, safety, side effects)..."
            value={form.topics}
            onChange={(e) => handleChange('topics', e.target.value)}
          />
        </div>

        {/* 5. Materials Shared */}
        <div className="form-group" ref={materialRef}>
          <label htmlFor="material-select">Materials Shared</label>
          <div className="input-with-icon">
            <BookOpen className="input-icon" size={16} />
            <input
              id="material-select"
              type="text"
              placeholder="Search clinical brochures or invites..."
              value={materialSearch}
              onChange={handleMaterialInput}
              onFocus={() => setShowMaterialDropdown(true)}
              autoComplete="off"
            />
          </div>
          {showMaterialDropdown && materials.length > 0 && (
            <ul className="autocomplete-dropdown">
              {materials.map((mat) => (
                <li key={mat.id} onClick={() => handleSelectMaterial(mat)}>
                  <span className="doc-name">{mat.name}</span>
                  <span className="doc-specialty">{mat.type}</span>
                </li>
              ))}
            </ul>
          )}
          {form.material_ids.length > 0 && (
            <div className="tags-container">
              {form.material_ids.map((id) => {
                const mat = materials.find(m => m.id === id) || { name: `Material ID: ${id}` };
                return (
                  <span key={id} className="tag-chip material-chip">
                    {mat.name}
                    <button type="button" onClick={() => dispatch(removeMaterial(id))}>
                      <X size={12} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* 6. Samples Distributed */}
        <div className="form-group">
          <label>Samples Distributed</label>
          <div className="sample-distribution-picker">
            <select
              value={selectedSampleId}
              onChange={(e) => setSelectedSampleId(e.target.value)}
            >
              <option value="">-- Select Drug Sample --</option>
              {samplesList.map((sample) => (
                <option key={sample.id} value={sample.id}>
                  {sample.name}
                </option>
              ))}
            </select>
            <div className="qty-picker">
              <input
                type="number"
                min="1"
                value={sampleQty}
                onChange={(e) => setSampleQty(Math.max(1, parseInt(e.target.value) || 1))}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleAddSample}
              disabled={!selectedSampleId}
            >
              <Plus size={14} /> Add
            </button>
          </div>

          {form.samples.length > 0 && (
            <div className="selected-samples-list">
              {form.samples.map((sample) => (
                <div key={sample.sample_id} className="selected-sample-row">
                  <div className="row-info">
                    <Package size={14} className="sample-row-icon" />
                    <span>{sample.name}</span>
                  </div>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="qty-adjust"
                      onClick={() => dispatch(updateSampleQty({ sample_id: sample.sample_id, quantity: sample.quantity - 1 }))}
                    >-</button>
                    <span className="qty-val">{sample.quantity}</span>
                    <button
                      type="button"
                      className="qty-adjust"
                      onClick={() => dispatch(updateSampleQty({ sample_id: sample.sample_id, quantity: sample.quantity + 1 }))}
                    >+</button>
                    <button
                      type="button"
                      className="btn-trash"
                      onClick={() => dispatch(removeSample(sample.sample_id))}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 7. Observed Sentiment */}
        <div className="form-group">
          <label>Observed/Inferred HCP Sentiment</label>
          <div className="sentiment-radio-group">
            {[
              { label: 'Positive', value: 'Positive', class: 'sent-pos' },
              { label: 'Neutral', value: 'Neutral', class: 'sent-neu' },
              { label: 'Negative', value: 'Negative', class: 'sent-neg' },
            ].map((opt) => (
              <label key={opt.value} className={`sentiment-radio-btn ${opt.class} ${form.sentiment === opt.value ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="sentiment"
                  value={opt.value}
                  checked={form.sentiment === opt.value}
                  onChange={() => handleChange('sentiment', opt.value)}
                />
                <Smile size={16} />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* 8. Outcomes & Follow-ups Textareas */}
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="outcomes-textarea">Outcomes / Actions</label>
            <textarea
              id="outcomes-textarea"
              rows="3"
              placeholder="Doctor's response, commitments, or key agreements..."
              value={form.outcomes}
              onChange={(e) => handleChange('outcomes', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="followup-textarea">Follow-up Actions</label>
            <textarea
              id="followup-textarea"
              rows="3"
              placeholder="Your planned follow-ups (schedule meetings, send docs)..."
              value={form.follow_up_actions}
              onChange={(e) => handleChange('follow_up_actions', e.target.value)}
            />
          </div>
        </div>

        {/* AI Suggested Follow-ups Sub-component */}
        <SuggestedFollowUps />

        {/* Submit Buttons */}
        <div className="form-actions-submit">
          <button
            type="button"
            className="btn btn-tertiary"
            onClick={() => dispatch(resetForm())}
          >
            Clear Form
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader size={16} className="spinner" />
                <span>Saving Log...</span>
              </>
            ) : (
              <span>Submit Interaction Log</span>
            )}
          </button>
        </div>
      </form>

      {/* Voice Note Simulation Modal */}
      {showVoiceModal && (
        <div className="modal-overlay animate-fade-in">
          <div className="modal-card">
            <div className="modal-header">
              <Mic size={20} className="modal-title-icon" />
              <h3>Simulate Voice Note Summary</h3>
              <button className="btn-close" onClick={() => setShowVoiceModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <p className="modal-description">
                Medical Reps often record a quick voice memo after a meeting. Choose a preset transcript below or write a custom one, then click "Summarize" to let the agent extract the details.
              </p>

              {voiceError && <div className="alert alert-danger">{voiceError}</div>}

              <div className="presets-list">
                {voiceTemplates.map((template, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="preset-btn"
                    onClick={() => setVoiceTranscript(template.text)}
                  >
                    <h4>{template.title}</h4>
                    <p>"{template.text.substring(0, 100)}..."</p>
                  </button>
                ))}
              </div>

              <div className="form-group textarea-group">
                <label>Transcript Draft</label>
                <textarea
                  rows="4"
                  value={voiceTranscript}
                  onChange={(e) => setVoiceTranscript(e.target.value)}
                  placeholder="Select a template above or type your meeting voice notes transcript here..."
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowVoiceModal(false)}
                disabled={voiceLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleVoiceSubmit}
                disabled={voiceLoading || !voiceTranscript.trim()}
              >
                {voiceLoading ? (
                  <>
                    <Loader size={16} className="spinner" />
                    <span>Summarizing via AI...</span>
                  </>
                ) : (
                  <>
                    <FileText size={16} />
                    <span>Summarize & Autofill Topics</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
