import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { documentTypeValues } from '@lomi/contracts/document-type';
import { Files, Inbox, Search } from 'lucide-react';
import { ErrorNotice } from '../../components/ErrorNotice';
import { documentQueries } from '../queries';
import { UploadButton } from '../upload/UploadButton';
import { DocumentTable } from './DocumentTable';
import { LibraryFilters, type ReviewFilter } from './LibraryFilters';
import { LibraryOverview } from './LibraryOverview';

export function DocumentList() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const query = useQuery(documentQueries.list());

  const selectedType = params.get('type');
  const collection = documentTypeValues.find((type) => type === selectedType);
  const documents = query.data?.filter(
    (doc) => !selectedType || doc.type === selectedType,
  );
  const searchTerm = search.trim().toLowerCase();
  const matches = (documents ?? []).filter((doc) => {
    if (!doc.title.toLowerCase().includes(searchTerm)) return false;
    if (filter === 'pending') return doc.progress.pending > 0;
    if (filter === 'done')
      return doc.status === 'extracted' && doc.progress.pending === 0;
    return true;
  });

  function clearFilters() {
    setSearch('');
    setFilter('all');
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            {collection ? t(`collections.${collection}`) : t('app.library')}
          </h1>
          <p>{t('library.description')}</p>
        </div>
        <UploadButton />
      </div>
      <LibraryOverview documents={documents} />
      <section className="library-table" aria-label={t('library.documents')}>
        <LibraryFilters
          search={search}
          filter={filter}
          onSearch={setSearch}
          onFilter={setFilter}
        />
        {query.isLoading ? (
          <div className="loading" role="status">
            {t('library.loading')}
          </div>
        ) : query.error ? (
          <ErrorNotice error={query.error} retry={() => void query.refetch()} />
        ) : matches.length ? (
          <DocumentTable documents={matches} />
        ) : (
          <EmptyLibrary
            hasDocuments={Boolean(documents?.length)}
            onClear={clearFilters}
          />
        )}
        {documents && !query.error && (
          <div className="table-foot">
            <Files size={14} />
            {t('library.count', { count: matches.length })}
          </div>
        )}
      </section>
    </>
  );
}

function EmptyLibrary({
  hasDocuments,
  onClear,
}: {
  hasDocuments: boolean;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="empty">
      {hasDocuments ? <Search size={30} /> : <Inbox size={30} />}
      <h2>{t(hasDocuments ? 'library.noMatch' : 'library.empty')}</h2>
      <p>{t(hasDocuments ? 'library.searchHint' : 'library.uploadHint')}</p>
      {hasDocuments ? (
        <button className="button secondary" onClick={onClear}>
          {t('library.clear')}
        </button>
      ) : (
        <UploadButton />
      )}
    </div>
  );
}
