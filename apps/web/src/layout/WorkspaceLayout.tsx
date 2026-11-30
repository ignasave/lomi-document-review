import { ChevronRight, Menu } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { defaultLocale, i18n } from '../i18n';
import { WorkspaceNavigation } from './WorkspaceNavigation';

export function WorkspaceLayout() {
  const { t } = useTranslation();
  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage ?? defaultLocale;
    document.title = t('app.title');
  }, [t]);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  useEffect(() => {
    setMenuOpen(false);
  }, [location.key]);
  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        {t('app.skip')}
      </a>
      {menuOpen && (
        <button
          className="scrim"
          onClick={() => setMenuOpen(false)}
          aria-label={t('app.closeNavigation')}
        />
      )}
      <aside className={'sidebar' + (menuOpen ? ' open' : '')}>
        <WorkspaceNavigation onClose={() => setMenuOpen(false)} />
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            className="icon-button mobile-only"
            aria-label={t('app.openNavigation')}
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={19} />
          </button>
          <span className="workspace-glyph" aria-hidden="true">
            L
          </span>
          <span>{t('app.workspace')}</span>
          <ChevronRight size={13} />
          <Link to="/">{t('app.library')}</Link>
          {location.pathname.startsWith('/documents/') && (
            <>
              <ChevronRight size={13} />
              <span>{t('app.review')}</span>
            </>
          )}
        </header>
        <main id="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
