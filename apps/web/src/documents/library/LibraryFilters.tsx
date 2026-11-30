import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';

const filters = [
  { value: 'all', label: 'common.allDocuments' },
  { value: 'pending', label: 'common.needsReview' },
  { value: 'done', label: 'common.reviewed' },
] as const;

export type ReviewFilter = (typeof filters)[number]['value'];

interface LibraryFiltersProps {
  search: string;
  filter: ReviewFilter;
  onSearch: (search: string) => void;
  onFilter: (filter: ReviewFilter) => void;
}

export function LibraryFilters({
  search,
  filter,
  onSearch,
  onFilter,
}: LibraryFiltersProps) {
  const { t } = useTranslation();
  return (
    <div className="table-toolbar">
      <div className="filters" role="group" aria-label={t('library.filter')}>
        {filters.map(({ value, label }) => (
          <button
            key={value}
            className={filter === value ? 'active' : ''}
            aria-pressed={filter === value}
            onClick={() => onFilter(value)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <label className="search">
        <Search size={16} />
        <input
          type="search"
          aria-label={t('library.search')}
          placeholder={t('library.placeholder')}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </label>
    </div>
  );
}
