import React from 'react';
import { Pagination } from '@mantine/core';
import { createStyles } from '@mantine/emotion';
import { FileCard } from './FileCard';
import { Mp3File } from '../types';

const useStyles = createStyles((theme) => ({
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
    gap: theme.spacing.md,
  },
}));

interface FileListProps {
  files: Mp3File[];
  selectedFiles: string[];
  setSelectedFiles: (files: string[]) => void;
  setEditingFile: (file: Mp3File | null) => void;
  playingPath: string | undefined;
  togglePlay: (file: Mp3File) => void;
}

export const FileList: React.FC<FileListProps> = ({
  files,
  selectedFiles,
  setSelectedFiles,
  setEditingFile,
  playingPath,
  togglePlay,
}) => {
  const { classes } = useStyles();
  const [page, setCurrentPage] = React.useState(1);
  const itemsPerPage = 12;
  const pageCount = Math.ceil(files.length / itemsPerPage);
  const currentPage = Math.min(page, Math.max(1, pageCount)); // songs may have gone

  const paginatedFiles = files.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <>
      <div className={classes.grid}>
        {paginatedFiles.map(file => (
          <FileCard
            key={file.path}
            file={file}
            selectedFiles={selectedFiles}
            setSelectedFiles={setSelectedFiles}
            setEditingFile={setEditingFile}
            isPlaying={playingPath === file.path}
            togglePlay={togglePlay}
          />
        ))}
      </div>
      <Pagination
        total={pageCount}
        value={currentPage}
        onChange={setCurrentPage}
        mt="md"
      />
    </>
  );
};
