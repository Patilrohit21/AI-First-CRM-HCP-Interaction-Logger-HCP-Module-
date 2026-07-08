import React from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateFormField } from '../store/interactionSlice';
import { Sparkles, Check } from 'lucide-react';

export default function SuggestedFollowUps() {
  const suggestions = useSelector((state) => state.chat.suggestions);
  const currentFollowUp = useSelector((state) => state.interaction.form.follow_up_actions);
  const dispatch = useDispatch();

  const handleAcceptSuggestion = (suggestion) => {
    let updatedText = currentFollowUp ? currentFollowUp.trim() : '';
    if (updatedText) {
      // Append on a new line
      updatedText += `\n- ${suggestion}`;
    } else {
      updatedText = `- ${suggestion}`;
    }
    dispatch(updateFormField({ field: 'follow_up_actions', value: updatedText }));
  };

  if (!suggestions || suggestions.length === 0) {
    return (
      <div className="suggested-followups-container empty">
        <Sparkles size={16} className="sparkle-icon-inactive" />
        <span>No follow-up suggestions generated yet. Log an interaction in chat or submit to generate suggestions.</span>
      </div>
    );
  }

  return (
    <div className="suggested-followups-container">
      <div className="suggested-header">
        <Sparkles size={16} className="sparkle-icon" />
        <h3>AI Suggested Follow-ups</h3>
      </div>
      <div className="suggestions-list">
        {suggestions.map((suggestion, index) => (
          <button
            key={index}
            type="button"
            className="suggestion-item"
            onClick={() => handleAcceptSuggestion(suggestion)}
            title="Click to add to Follow-up Actions"
          >
            <span className="suggestion-text">{suggestion}</span>
            <div className="add-suggestion-badge">
              <Check size={12} />
              <span>Accept</span>
            </div>
          </button>
        ))}
      </div>
      <p className="suggestions-help">Click any suggestion above to add it to your follow-up actions list.</p>
    </div>
  );
}
