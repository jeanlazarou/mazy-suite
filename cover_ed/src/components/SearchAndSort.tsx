import React from 'react';
import { Group, TextInput, Select, Button } from '@mantine/core';
import { SortKey } from '../library';

interface SearchAndSortProps {
  search: string;
  setSearch: (search: string) => void;
  sortBy: SortKey;
  setSortBy: (sortBy: SortKey) => void;
  selectedCount: number;
  setBulkEditing: (editing: boolean) => void;
}

export const SearchAndSort: React.FC<SearchAndSortProps> = ({
  search,
  setSearch,
  sortBy,
  setSortBy,
  selectedCount,
  setBulkEditing,
}) => (
  <Group mb="md">
    <TextInput
      placeholder="Search files..."
      value={search}
      onChange={(event) => setSearch(event.currentTarget.value)}
    />
    <Select
      placeholder="Sort by"
      value={sortBy}
      onChange={(value) => setSortBy((value as SortKey | null) || 'title')}
      data={[
        { value: 'title', label: 'Title' },
        { value: 'artist', label: 'Artist' },
        { value: 'album', label: 'Album' },
      ]}
    />
    <Button onClick={() => setBulkEditing(true)} disabled={selectedCount === 0}>
      Bulk Edit{selectedCount > 0 && ` (${selectedCount})`}
    </Button>
  </Group>
);
