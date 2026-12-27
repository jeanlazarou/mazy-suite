import React from 'react';
import { Button, Group, Breadcrumbs, Text } from '@mantine/core';
import { open } from '@tauri-apps/plugin-dialog';
import { breadcrumbs } from '../library';

interface DirectorySelectorProps {
  currentDir: string;
  setCurrentDir: (dir: string) => void;
}

export const DirectorySelector: React.FC<DirectorySelectorProps> = ({ currentDir, setCurrentDir }) => {
  const handleSelectDirectory = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (selected && typeof selected === 'string') {
      setCurrentDir(selected);
    }
  };

  const crumbs = breadcrumbs(currentDir).map(({ label, path }) => (
    <Text key={path} style={{ cursor: 'pointer' }} onClick={() => setCurrentDir(path)}>
      {label}
    </Text>
  ));

  return (
    <>
      <Group mb="md">
        <Button onClick={handleSelectDirectory}>Select Directory</Button>
      </Group>
      <Breadcrumbs mb="md">{crumbs}</Breadcrumbs>
    </>
  );
};
