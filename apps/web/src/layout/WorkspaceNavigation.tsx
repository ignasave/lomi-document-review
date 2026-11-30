import { documentTypeValues } from '@lomi/contracts/document-type';
import { ArrowUpRight, BookOpen, Files, PanelLeftClose } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { documentTypeIcons } from '../documents/components/DocumentIcon';

export function WorkspaceNavigation({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const location = useLocation();
  const isLibrary = location.pathname === '/';
  const type = params.get('type');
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
        <button
          className="icon-button mobile-only"
          aria-label={t('app.closeNavigation')}
          onClick={onClose}
        >
          <PanelLeftClose size={18} />
        </button>
      </div>
      <nav aria-label={t('app.navigation')}>
        <div className="nav-heading">{t('app.workspace')}</div>
        <Link
          className={'nav-link ' + (isLibrary && !type ? 'selected' : '')}
          to="/"
        >
          <Files size={17} /> {t('common.allDocuments')}
        </Link>
        <div className="nav-heading collections">{t('app.collections')}</div>
        {documentTypeValues.map((key) => {
          const Icon = documentTypeIcons[key];
          return (
            <Link
              className={
                'nav-link ' + (isLibrary && type === key ? 'selected' : '')
              }
              to={'/?type=' + key}
              key={key}
            >
              <Icon size={17} />
              {t(`collections.${key}`)}
            </Link>
          );
        })}
      </nav>
      <div className="side-footer">
        <a href="/docs/" target="_blank" rel="noreferrer">
          <BookOpen size={16} /> {t('app.apiReference')}{' '}
          <ArrowUpRight size={13} />
        </a>
      </div>
    </>
  );
}
