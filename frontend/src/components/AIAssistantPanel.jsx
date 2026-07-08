import React, { useState, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { sendChatMessage, addUserMessage } from '../store/chatSlice';
import { Send, Bot, User, Sparkles, Loader, Terminal } from 'lucide-react';

export default function AIAssistantPanel() {
  const dispatch = useDispatch();
  const messages = useSelector((state) => state.chat.messages);
  const loading = useSelector((state) => state.chat.loading);
  const voiceConsent = useSelector((state) => state.chat.voiceConsent);
  const [inputText, setInputText] = useState('');
  
  const chatEndRef = useRef(null);

  // Auto-scroll chat window to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!inputText.trim() || loading) return;

    const message = inputText.trim();
    setInputText('');

    // Add user message to history
    dispatch(addUserMessage(message));

    // Send to agent endpoint
    dispatch(sendChatMessage({ message, voiceConsent }));
  };

  // Quick Chips to help users try different Intents
  const quickChips = [
    {
      label: "📝 Log Meeting",
      text: "Met with Dr. Jane Doe today, discussed Product A side effects and efficacy, sentiment positive, shared boarding slides, distributed 2 Product A 10mg starter kits."
    },
    {
      label: "🔍 Query Dr. Sharma",
      text: "What did we discuss with Dr. Sharma last time?"
    },
    {
      label: "✏️ Change Sentiment",
      text: "Change the sentiment of my last logged interaction to Negative."
    },
    {
      label: "🔬 Analyze Text Sentiment",
      text: "Analyze the sentiment of this note: The physician expressed severe reservations about prescribing Product B due to patient cost concerns."
    }
  ];

  const handleChipClick = (text) => {
    setInputText(text);
  };

  return (
    <div className="panel-card assistant-panel animate-fade-in">
      <div className="panel-header chat-header">
        <Bot size={22} className="header-icon" />
        <div className="title-area">
          <h2>AI Medical Assistant</h2>
          <span className="status-badge">LangGraph Orchestrated</span>
        </div>
      </div>

      {/* Chat Messages Log */}
      <div className="chat-history-container">
        {messages.map((msg, index) => (
          <div key={index} className={`chat-message ${msg.sender === 'user' ? 'message-user' : 'message-agent'}`}>
            <div className="avatar-wrapper">
              {msg.sender === 'user' ? (
                <div className="avatar user-avatar"><User size={14} /></div>
              ) : (
                <div className="avatar agent-avatar"><Bot size={14} /></div>
              )}
            </div>
            <div className="message-bubble">
              <p className="message-text">{msg.text}</p>
              <span className="message-time">
                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          </div>
        ))}

        {loading && (
          <div className="chat-message message-agent loading">
            <div className="avatar agent-avatar"><Bot size={14} /></div>
            <div className="message-bubble loading-bubble">
              <Loader size={16} className="spinner" />
              <span>Agent is reasoning...</span>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Quick Prompts Chips */}
      <div className="quick-chips-wrapper">
        <span className="chips-title">
          <Terminal size={12} />
          Suggested Triggers:
        </span>
        <div className="chips-container">
          {quickChips.map((chip, idx) => (
            <button
              key={idx}
              type="button"
              className="quick-chip"
              onClick={() => handleChipClick(chip.text)}
              title={chip.text}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Input form */}
      <form onSubmit={handleSend} className="chat-input-form">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={voiceConsent ? "Type or ask the assistant... (Voice Consent Active)" : "Describe meeting or ask a question..."}
          disabled={loading}
        />
        <button
          type="submit"
          className="btn btn-primary btn-chat-send"
          disabled={loading || !inputText.trim()}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
