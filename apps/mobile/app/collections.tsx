// FR-502 Collections route (mobile): the overview, `?id=beatitudes` for a named collection, or
// `?book=45&category=PROMISE` for one category across a book, `?mine=1` for the reader's own marks (FR-506).
import { useMemo } from 'react';

import { useLocalSearchParams } from 'expo-router';

import { BOOKS, SIGNAL_CATEGORY_ORDER, type PassageListKind } from '@breath-and-word/core';

import { CollectionsScreen, PassageListScreen } from '../src/app/CollectionsScreen';
import { MyMarksScreen } from '../src/app/MyMarksScreen';

export default function CollectionsRoute() {
  const { id, book, category, mine } = useLocalSearchParams<{ mine?: string; id?: string; book?: string; category?: string }>();
  const list = useMemo<PassageListKind | null>(() => {
    if (typeof id === 'string' && id !== '') return { kind: 'collection', collectionId: id };
    const bookNumber = BOOKS.find((b) => b.number === Number(book))?.number;
    const known = SIGNAL_CATEGORY_ORDER.find((c) => c === category);
    return bookNumber !== undefined && known !== undefined ? { kind: 'book', bookNumber, category: known } : null;
  }, [id, book, category]);
  if (mine === '1') return <MyMarksScreen />;
  return list === null ? <CollectionsScreen /> : <PassageListScreen list={list} />;
}
