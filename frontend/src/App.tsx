import { useEffect, useState } from 'react';
import type { NavRoute } from './types';
import { api } from './lib/api';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Contacts } from './pages/Contacts';
import { ContactDetails } from './pages/ContactDetails';
import { Resumes } from './pages/Resumes';
import { TopMatches } from './pages/TopMatches';
import { Companies } from './pages/Companies';
import { OutreachPipeline } from './pages/OutreachPipeline';
import { OutreachDetails } from './pages/OutreachDetails';
import { FollowUps } from './pages/FollowUps';
import { EmailTemplates } from './pages/EmailTemplates';
import { SentEmails } from './pages/SentEmails';
import { Replies } from './pages/Replies';
import { Analytics } from './pages/Analytics';
import { Settings } from './pages/Settings';

export function App() {
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [selectedOutreachId, setSelectedOutreachId] = useState<string | null>(null);
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('gmail')) {
      setRoute('settings');
      window.history.replaceState({}, '', window.location.pathname);
    }
    const checkHealth = () => {
      api
        .get<{ status: string }>('/health')
        .then((res) => setDbConnected(res.status === 'ok'))
        .catch(() => setDbConnected(false));
    };
    checkHealth();
    const timer = window.setInterval(checkHealth, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const handleNavigate = (next: NavRoute) => {
    setRoute(next);
    setSelectedContactId(null);
    setSelectedOutreachId(null);
    if (next !== 'companies') setSelectedCompanyId(null);
  };

  const openContact = (contactId: string) => {
    setRoute('contacts');
    setSelectedOutreachId(null);
    setSelectedContactId(contactId);
  };

  const openCompany = (companyId: string) => {
    setRoute('companies');
    setSelectedContactId(null);
    setSelectedOutreachId(null);
    setSelectedCompanyId(companyId);
  };

  const openOutreach = (outreachId: string) => {
    setRoute('pipeline');
    setSelectedContactId(null);
    setSelectedOutreachId(outreachId);
  };

  const renderPage = () => {
    switch (route) {
      case 'dashboard':
        return <Dashboard onNavigate={handleNavigate} />;
      case 'contacts':
        return selectedContactId ? (
          <ContactDetails
            contactId={selectedContactId}
            onBack={() => setSelectedContactId(null)}
            onDeleted={() => setSelectedContactId(null)}
            onOpenCompanies={openCompany}
          />
        ) : (
          <Contacts onOpenContact={openContact} />
        );
      case 'resumes':
        return <Resumes onNavigate={handleNavigate} />;
      case 'top-matches':
        return (
          <TopMatches
            onNavigate={handleNavigate}
            onOpenOutreach={openOutreach}
          />
        );
      case 'companies':
        return (
          <Companies
            initialCompanyId={selectedCompanyId}
            onOpenContact={openContact}
          />
        );
      case 'pipeline':
        return selectedOutreachId ? (
          <OutreachDetails
            outreachId={selectedOutreachId}
            onBack={() => setSelectedOutreachId(null)}
            onDeleted={() => setSelectedOutreachId(null)}
            onOpenContact={openContact}
          />
        ) : (
          <OutreachPipeline onOpenOutreach={openOutreach} />
        );
      case 'follow-ups':
        return <FollowUps onOpenOutreach={openOutreach} />;
      case 'templates':
        return <EmailTemplates />;
      case 'sent':
        return <SentEmails onOpenOutreach={openOutreach} />;
      case 'replies':
        return <Replies onOpenOutreach={openOutreach} />;
      case 'analytics':
        return <Analytics />;
      case 'settings':
        return <Settings />;
      default:
        return <Dashboard onNavigate={handleNavigate} />;
    }
  };

  return (
    <Layout activeRoute={route} onNavigate={handleNavigate} dbConnected={dbConnected}>
      {renderPage()}
    </Layout>
  );
}
