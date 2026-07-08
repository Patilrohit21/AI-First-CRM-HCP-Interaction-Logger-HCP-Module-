import React from 'react';
import LogInteractionForm from './components/LogInteractionForm';
import AIAssistantPanel from './components/AIAssistantPanel';
import { Activity, ShieldAlert, Award } from 'lucide-react';

export default function App() {
  return (
    <div className="app-container">
      {/* Navigation Header */}
      <header className="app-header">
        <div className="header-logo">
          <div className="logo-icon-wrapper">
            <Activity className="logo-icon animate-pulse" size={20} />
          </div>
          <h1>AI-First CRM</h1>
          <span className="module-tag">HCP Module</span>
        </div>
        <div className="header-status">
          <div className="status-item">
            <Award size={14} className="status-icon" />
            <span>Rep ID: <strong>MED-88402</strong></span>
          </div>
          <span className="user-badge">Medical Representative</span>
        </div>
      </header>

      {/* Main Two-Column Panel Layout */}
      <main className="dashboard-grid">
        {/* Left Panel: Structured Form */}
        <section className="dashboard-column">
          <LogInteractionForm />
        </section>

        {/* Right Panel: AI Chat Assistant */}
        <section className="dashboard-column">
          <AIAssistantPanel />
        </section>
      </main>

      {/* Footer / Info Banner */}
      <footer className="app-footer">
        <div className="footer-content">
          <ShieldAlert size={14} />
          <span>This portal is HIPAA-compliant. All patient data must be de-identified before logging conversations.</span>
        </div>
      </footer>
    </div>
  );
}
