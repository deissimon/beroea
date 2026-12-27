export type DbName = 'core' | 'library' | 'user';
export type Param = string | number | null;
export interface Driver {
  query<T = Record<string, any>>(db: DbName, sql: string, params?: Param[]): Promise<T[]>;
  /** Whether the big library of commentaries and dictionaries is installed. */
  hasLibrary: boolean;
}
