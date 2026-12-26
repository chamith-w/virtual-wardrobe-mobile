import { useEffect, useState } from 'react';

import { searchCities } from './openMeteo';
import type { CityResult } from './types';

const SEARCH_DELAY_MS = 300;

/** Finds cities as you type. The last results stay up while the next search runs, so the list doesn't flicker. */
export function useCitySearch(query: string) {
  const [found, setFound] = useState<{ query: string; results: CityResult[]; failed: boolean } | null>(null);

  useEffect(() => {
    const name = query.trim();
    if (name.length < 2) return;
    let alive = true;
    const timer = setTimeout(() => {
      searchCities(name)
        .then((results) => alive && setFound({ query: name, results, failed: false }))
        .catch(() => alive && setFound({ query: name, results: [], failed: true }));
    }, SEARCH_DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  const name = query.trim();
  const active = name.length >= 2;
  const searching = active && found?.query !== name;
  return {
    name,
    active,
    searching,
    results: active ? (found?.results ?? []) : [],
    failed: active && !searching && !!found?.failed,
  };
}
