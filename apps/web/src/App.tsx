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
import { DocumentList } from './documents/DocumentList'
import { DetailRoute } from './documents/DocumentDetail'

function Navigation({ close }: { close: () => void }) {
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
        <button className="icon-button mobile-only" aria-label="Close navigation" onClick={close}>
          <PanelLeftClose size={18} />
        </button>
      </div>
      <nav aria-label="Workspace navigation">
        <div className="nav-heading">Workspace</div>
        <Link className={'nav-link ' + (isLibrary && !type ? 'selected' : '')} to="/">
          <Files size={17} /> All documents
        </Link>
        <div className="nav-heading collections">Collections</div>
        {(
          [
            ['invoice', 'Invoices', ReceiptText],
            ['lease', 'Leases', ScrollText],
            ['market_report', 'Market reports', ChartNoAxesColumnIncreasing],
          ] as const
        ).map(([key, label, Icon]) => (
          <Link
            className={'nav-link ' + (isLibrary && type === key ? 'selected' : '')}
            to={'/?type=' + key}
            key={key}
          >
            <Icon size={17} />
            {label}
          </Link>
        ))}
      </nav>
      <div className="side-footer">
        <a href="/docs/" target="_blank" rel="noreferrer">
          <BookOpen size={16} /> API reference <ArrowUpRight size={13} />
        </a>
      </div>
    </>
  )
}
export function App() {
  const [menu, setMenu] = useState(false),
    location = useLocation()
  useEffect(() => {
    setMenu(false)
  }, [location.key])
  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {menu && <button className="scrim" onClick={() => setMenu(false)} aria-label="Close navigation" />}
      <aside className={'sidebar' + (menu ? ' open' : '')}>
        <Navigation close={() => setMenu(false)} />
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            className="icon-button mobile-only"
            aria-label="Open navigation"
            onClick={() => setMenu(true)}
          >
            <Menu size={19} />
          </button>
          <span className="workspace-glyph" aria-hidden="true">
            L
          </span>
          <span>Workspace</span>
          <ChevronRight size={13} />
          <Link to="/">Document library</Link>
          {location.pathname.startsWith('/documents/') && (
            <>
              <ChevronRight size={13} />
              <span>Document review</span>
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
                  <h1>Page not found</h1>
                  <Link to="/">
                    <ArrowLeft size={16} /> Back to documents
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
