import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  ChartNoAxesColumnIncreasing,
  ChevronRight,
  Files,
  Menu,
  PanelLeftClose,
  ReceiptText,
  ScrollText,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { defaultLocale, i18n } from './i18n'
import { DocumentList } from './documents/DocumentList'
import { DetailRoute } from './documents/DocumentDetail'

function Navigation({ close }: { close: () => void }) {
  const { t } = useTranslation()
  const [params] = useSearchParams(),
    location = useLocation()
  const isLibrary = location.pathname === '/'
  const type = params.get('type')
  return (
    <>
      <div className="brand-bar">
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          lomi<span className="brand-dot">.</span>
        </Link>
        <button className="icon-button mobile-only" aria-label={t('app.closeNavigation')} onClick={close}>
          <PanelLeftClose size={18} />
        </button>
      </div>
      <nav aria-label={t('app.navigation')}>
        <div className="nav-heading">{t('app.workspace')}</div>
        <Link className={'nav-link ' + (isLibrary && !type ? 'selected' : '')} to="/">
          <Files size={17} /> {t('common.allDocuments')}
        </Link>
        <div className="nav-heading collections">{t('app.collections')}</div>
        {(
          [
            ['invoice', ReceiptText],
            ['lease', ScrollText],
            ['market_report', ChartNoAxesColumnIncreasing],
          ] as const
        ).map(([key, Icon]) => (
          <Link
            className={'nav-link ' + (isLibrary && type === key ? 'selected' : '')}
            to={'/?type=' + key}
            key={key}
          >
            <Icon size={17} />
            {t(`collections.${key}`)}
          </Link>
        ))}
      </nav>
      <div className="side-footer">
        <a href="/docs/" target="_blank" rel="noreferrer">
          <BookOpen size={16} /> {t('app.apiReference')} <ArrowUpRight size={13} />
        </a>
      </div>
    </>
  )
}
export function App() {
  const { t } = useTranslation()
  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage ?? defaultLocale
    document.title = t('app.title')
  }, [t])
  const [menu, setMenu] = useState(false),
    location = useLocation()
  useEffect(() => {
    setMenu(false)
  }, [location.key])
  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        {t('app.skip')}
      </a>
      {menu && (
        <button className="scrim" onClick={() => setMenu(false)} aria-label={t('app.closeNavigation')} />
      )}
      <aside className={'sidebar' + (menu ? ' open' : '')}>
        <Navigation close={() => setMenu(false)} />
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            className="icon-button mobile-only"
            aria-label={t('app.openNavigation')}
            onClick={() => setMenu(true)}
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
          <Routes>
            <Route path="/" element={<DocumentList />} />
            <Route path="/documents/:id" element={<DetailRoute />} />
            <Route path="/documents/:id/versions/:version" element={<DetailRoute />} />
            <Route
              path="*"
              element={
                <section className="empty">
                  <h1>{t('app.missing')}</h1>
                  <Link to="/">
                    <ArrowLeft size={16} /> {t('app.back')}
                  </Link>
                </section>
              }
            />
          </Routes>
        </main>
      </div>
    </div>
  )
}
