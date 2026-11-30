// All operations on the supplied repository share one commit or rollback.
export type InTransaction<Repository> = <T>(
  work: (repository: Repository) => Promise<T>,
) => Promise<T>;
