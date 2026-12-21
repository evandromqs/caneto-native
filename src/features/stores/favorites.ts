import { useCallback, useState } from 'react';
import type { Store } from './model';

const KEY = 'caneto.stores.favorites.v1';
const MAX_FAVORITES = 60;

type FavoriteMap = Record<string, Store>;

function read(): FavoriteMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) as FavoriteMap : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function write(map: FavoriteMap) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(map));
  } catch { /* armazenamento cheio ou indisponível: favorito vale só nesta sessão */ }
}

/** Guarda só o que o cartão precisa; o catálogo é recarregado ao abrir a loja. */
function slim(store: Store): Store {
  const { catalog: _catalog, photos: _photos, weekdayText: _weekdayText, ...rest } = store;
  return rest;
}

export function useFavoriteStores() {
  const [favorites, setFavorites] = useState<FavoriteMap>(read);

  const toggle = useCallback((store: Store) => {
    setFavorites(previous => {
      const next = { ...previous };
      if (next[store.id]) delete next[store.id];
      else {
        next[store.id] = slim(store);
        const ids = Object.keys(next);
        if (ids.length > MAX_FAVORITES) delete next[ids[0]];
      }
      write(next);
      return next;
    });
  }, []);

  return { favorites, favoriteIds: new Set(Object.keys(favorites)), toggle };
}
