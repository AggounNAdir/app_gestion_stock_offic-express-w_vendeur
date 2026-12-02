import React, { useEffect, useState } from 'react';
import { applyTheme, THEMES } from './api.ts';
import type { ThemeKey } from './api.ts';
import { detectPortalEntryMode, LoginView } from './components/LoginView.tsx';
import type { PortalEntryMode, SessionState } from './components/LoginView.tsx';
import { BureauPageContent } from './components/BureauPages.tsx';
import { PortalClientView } from './components/PortalClientView.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAComponents.tsx';

const NAV_GROUPS: {
  section: string;
  items: { icon: string; label: string; key: string; roles?: string[] }[];
}[] = [
  {
    section: 'Accueil',
    items: [{ icon: '🏠', label: 'Tableau de Bord', key: 'dashboard' }],
  },
  {
    section: 'Référentiels & Partenaires',
    items: [
      { icon: '📦', label: 'Produits', key: 'produits', roles: ['admin', 'gestionnaire', 'vendeur', 'lecture_seule'] },
      { icon: '💲', label: 'Grille des Prix', key: 'grille_prix', roles: ['admin', 'gestionnaire', 'vendeur', 'lecture_seule'] },
      { icon: '👥', label: 'Clients', key: 'clients', roles: ['admin', 'gestionnaire', 'vendeur', 'lecture_seule'] },
      { icon: '🏭', label: 'Fournisseurs', key: 'fournisseurs', roles: ['admin', 'gestionnaire', 'vendeur', 'lecture_seule'] },
    ],
  },
  {
    section: 'Stock & Entrepôts',
    items: [
      { icon: '🏭', label: 'Dépôts & Transferts', key: 'depots', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
      { icon: '📋', label: 'Mouvements Stock', key: 'mouvements_stock', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
    ],
  },
  {
    section: 'Achats & Retours',
    items: [
      { icon: '🛒', label: "Bons d'Achat", key: 'bons_achat', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
      { icon: '↩️', label: 'Retours Clients / Achats', key: 'retours', roles: ['admin', 'gestionnaire', 'vendeur', 'lecture_seule'] },
    ],
  },
  {
    section: 'Ventes & Portail Client',
    items: [
      { icon: '🖥️', label: 'Caisse Rapide (POS)', key: 'pos_caisse', roles: ['admin', 'gestionnaire', 'caissier', 'lecture_seule'] },
      { icon: '📝', label: 'Devis / Proforma', key: 'devis', roles: ['admin', 'gestionnaire', 'vendeur', 'caissier', 'lecture_seule'] },
      { icon: '🏷️', label: 'Bons de Vente', key: 'bons_vente', roles: ['admin', 'gestionnaire', 'vendeur', 'caissier', 'lecture_seule'] },
      { icon: '🧾', label: 'Factures', key: 'factures', roles: ['admin', 'gestionnaire', 'comptable', 'vendeur', 'caissier', 'lecture_seule'] },
      { icon: '📩', label: 'Commandes Portail', key: 'cmd_portail', roles: ['admin', 'gestionnaire', 'vendeur', 'caissier', 'lecture_seule'] },
    ],
  },
  {
    section: 'Tournées & Vendeurs',
    items: [
      { icon: '🧑‍💼', label: 'Vendeurs', key: 'vendeurs', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
      { icon: '🚚', label: 'Chargements Camion', key: 'chargements', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
      { icon: '🔄', label: 'Retours Vendeurs', key: 'retours_vendeur', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
      { icon: '🗺️', label: 'Prospects Vendeurs', key: 'prospects_vendeurs', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
      { icon: '📍', label: 'Suivi & Pointages', key: 'portail_suivi', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
    ],
  },
  {
    section: 'Finances & Trésorerie',
    items: [
      { icon: '💰', label: 'Caisses & Trésorerie', key: 'caisses', roles: ['admin', 'gestionnaire', 'comptable', 'caissier', 'lecture_seule'] },
      { icon: '💳', label: 'Versements', key: 'versements', roles: ['admin', 'gestionnaire', 'comptable', 'vendeur', 'caissier', 'lecture_seule'] },
      { icon: '📊', label: 'Situations', key: 'situations', roles: ['admin', 'gestionnaire', 'comptable', 'vendeur', 'caissier', 'lecture_seule'] },
      { icon: '📅', label: 'Échéancier & Relances', key: 'echeancier', roles: ['admin', 'gestionnaire', 'comptable', 'vendeur', 'caissier', 'lecture_seule'] },
    ],
  },
  {
    section: 'Comptabilité & Analyse',
    items: [
      { icon: '📑', label: 'Comptabilité & Bilan', key: 'comptabilite', roles: ['admin', 'gestionnaire', 'comptable', 'lecture_seule'] },
      { icon: '📈', label: 'Statistiques', key: 'statistiques', roles: ['admin', 'gestionnaire', 'comptable', 'vendeur', 'lecture_seule'] },
    ],
  },
  {
    section: 'Administration',
    items: [
      { icon: '🏢', label: 'Profils Entreprise', key: 'profils', roles: ['admin', 'gestionnaire', 'lecture_seule'] },
      { icon: '🔐', label: 'Utilisateurs', key: 'utilisateurs', roles: ['admin'] },
      { icon: '🗂️', label: "Journal d'audit", key: 'journal_audit', roles: ['admin'] },
    ],
  },
];

const CLIENT_SESSION_KEY = 'gs_session_client';
const BUREAU_SESSION_KEY = 'gs_session_bureau';
const BUREAU_PAGE_KEY = 'gs_active_page_bureau';

function loadSavedSession(mode: PortalEntryMode): SessionState | null {
  try {
    const key = mode === 'bureau' ? BUREAU_SESSION_KEY : CLIENT_SESSION_KEY;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionState;
    if (!parsed || typeof parsed !== 'object' || !parsed.token) return null;
    if (mode === 'bureau' && parsed.kind === 'admin') return parsed;
    if (mode === 'client' && parsed.kind === 'client') return parsed;
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const [portalMode, setPortalMode] = useState<PortalEntryMode>(() => detectPortalEntryMode());
  const [session, setSession] = useState<SessionState | null>(() =>
    loadSavedSession(detectPortalEntryMode())
  );
  const [activePage, setActivePage] = useState(() => {
    try {
      return localStorage.getItem(BUREAU_PAGE_KEY) || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    Accueil: true,
    'Référentiels & Partenaires': true,
    'Stock & Entrepôts': true,
    'Achats & Retours': true,
    'Ventes & Portail Client': true,
    'Tournées & Vendeurs': true,
    'Finances & Trésorerie': true,
    'Comptabilité & Analyse': true,
  });
  const [themeKey, setThemeKey] = useState<ThemeKey>(() => {
    const saved = localStorage.getItem('gs_theme') as ThemeKey | null;
    return saved && saved in THEMES ? saved : 'clair';
  });

  useEffect(() => {
    const onPopState = () => {
      const nextMode = detectPortalEntryMode();
      setPortalMode(nextMode);
      setSession(loadSavedSession(nextMode));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    applyTheme(themeKey);
    localStorage.setItem('gs_theme', themeKey);
  }, [themeKey]);

  useEffect(() => {
    if (session?.kind === 'admin') {
      try {
        localStorage.setItem(BUREAU_PAGE_KEY, activePage);
      } catch {
        // ignore storage quota errors
      }
    }
  }, [activePage, session]);

  const handleLogin = (nextSession: SessionState) => {
    setSession(nextSession);
    try {
      const key = nextSession.kind === 'admin' ? BUREAU_SESSION_KEY : CLIENT_SESSION_KEY;
      localStorage.setItem(key, JSON.stringify(nextSession));
    } catch {
      // ignore
    }
    if (nextSession.kind === 'admin') {
      const defaultPage = nextSession.role === 'comptable' ? 'comptabilite' : 'dashboard';
      setActivePage(defaultPage);
    } else {
      setActivePage('dashboard');
    }
  };

  const handleLogout = () => {
    try {
      const key = session?.kind === 'admin' || portalMode === 'bureau'
        ? BUREAU_SESSION_KEY
        : CLIENT_SESSION_KEY;
      localStorage.removeItem(key);
      if (portalMode === 'bureau') {
        localStorage.removeItem(BUREAU_PAGE_KEY);
      }
    } catch {
      // ignore
    }
    setSession(null);
  };

  // Validate restored session token with server (clears only on 401/403, keeps if offline)
  useEffect(() => {
    if (!session?.token) return;
    let cancelled = false;
    const url =
      session.kind === 'client' ? '/api/portal/clients/me' : '/api/bureau/me';
    fetch(url, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
      .then((res) => {
        if (!cancelled && (res.status === 401 || res.status === 403)) {
          handleLogout();
        }
      })
      .catch(() => {
        // Offline / network error: preserve cached session
      });
    return () => {
      cancelled = true;
    };
  }, [session?.token, session?.kind]);

  if (!session) {
    return (
      <>
        <LoginView onLogin={handleLogin} portalMode={portalMode} />
        <OfflineIndicator />
      </>
    );
  }

  if (session.kind === 'client') {
    return (
      <>
        <PortalClientView
          token={session.token}
          onLogout={handleLogout}
        />
        <OfflineIndicator />
      </>
    );
  }

  const toggleGroup = (section: string) => {
    setExpanded((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span>📦 GESTION STOCK</span>
          <select
            className="select"
            style={{ padding: '3px 6px', fontSize: 11 }}
            value={themeKey}
            onChange={(e) => setThemeKey(e.target.value as ThemeKey)}
            title="Changer le thème"
          >
            {(Object.keys(THEMES) as ThemeKey[]).map((k) => (
              <option key={k} value={k}>
                {THEMES[k].emoji} {THEMES[k].name}
              </option>
            ))}
          </select>
        </div>

        <nav className="sidebar-nav">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.roles || item.roles.includes(session.role)
            );
            if (visibleItems.length === 0) return null;
            const isOpen = !!expanded[group.section];
            return (
              <div key={group.section} style={{ marginBottom: 4 }}>
                <button
                  type="button"
                  className="nav-section-btn"
                  onClick={() => toggleGroup(group.section)}
                >
                  <span>{isOpen ? '▾' : '▸'}</span>
                  <span>{group.section}</span>
                </button>
                {isOpen &&
                  visibleItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className={`nav-item-btn ${
                        activePage === item.key ? 'active' : ''
                      }`}
                      onClick={() => setActivePage(item.key)}
                    >
                      <span>
                        {item.icon} {item.label}
                      </span>
                    </button>
                  ))}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontWeight: 700 }}>👤 {session.nom_complet}</div>
          <div style={{ color: 'var(--muted)', marginBottom: 8 }}>
            Rôle : {session.role}
          </div>
          <div style={{ marginBottom: 8 }}>
            <PWAInstallButton compact />
          </div>
          <button
            type="button"
            className="btn btn-red"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={handleLogout}
          >
            🚪 Déconnexion
          </button>
        </div>
      </aside>

      <main className="main-area">
        <BureauPageContent
          pageKey={activePage}
          token={session.token}
          userRole={session.role}
          onNavigate={setActivePage}
          themeKey={themeKey}
          onChangeTheme={setThemeKey}
        />
      </main>
      <OfflineIndicator />
    </div>
  );
}
