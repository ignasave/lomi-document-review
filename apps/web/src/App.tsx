import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Route, Routes } from 'react-router-dom';
import { DetailRoute } from './documents/detail/DocumentDetail';
import { DocumentList } from './documents/library/DocumentList';
import { WorkspaceLayout } from './layout/WorkspaceLayout';

function PageNotFound() {
  const { t } = useTranslation();
  return (
    <section className="empty">
      <h1>{t('app.missing')}</h1>
      <Link to="/">
        <ArrowLeft size={16} /> {t('app.back')}
      </Link>
    </section>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<WorkspaceLayout />}>
        <Route index element={<DocumentList />} />
        <Route path="documents/:id" element={<DetailRoute />} />
        <Route
          path="documents/:id/versions/:version"
          element={<DetailRoute />}
        />
        <Route path="*" element={<PageNotFound />} />
      </Route>
    </Routes>
  );
}
