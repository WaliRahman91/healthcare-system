import { useEffect, useState } from "react";

import useFetch from "./useFetch.js";

export const PAGE_SIZE = 15;

/** Search, filters and page number for a list endpoint. */
export default function useList(url, initialFilters = {}) {
  const [search, setSearchText] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(0);

  // Wait until typing pauses before asking the server.
  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const params = { limit: PAGE_SIZE, offset: page * PAGE_SIZE };
  if (appliedSearch) params.search = appliedSearch;
  for (const [name, value] of Object.entries(filters)) if (value) params[name] = value;

  const { data, error, loading, reload } = useFetch(url, params);

  // Deleting the last row of the last page leaves that page empty.
  useEffect(() => {
    if (data && page > 0 && data.items.length === 0) setPage(page - 1);
  }, [data, page]);

  const setFilter = (name, value) => {
    setFilters((previous) => ({ ...previous, [name]: value }));
    setPage(0);
  };

  return {
    rows: data?.items ?? [],
    total: data?.total ?? 0,
    error,
    loading,
    reload,
    search,
    setSearch: setSearchText,
    filters,
    setFilter,
    page,
    setPage,
    isFiltered: Boolean(appliedSearch) || Object.values(filters).some(Boolean),
  };
}
