import React, { useState } from 'react';
import { Modal, TextInput, NumberInput, Button, Box, Text } from '@mantine/core';
import { useForm } from '@mantine/form';
import { Dropzone, FileRejection } from '@mantine/dropzone';
import { invoke } from '@tauri-apps/api/core';
import { Mp3File } from '../types';
import { FormValues, bulkChanges, changesTo, displayTitle, initialValues } from '../library';
import { ImageCropModal } from './ImageCropModal';
import { imageToJpeg, RENDER_SIZE, RENDER_SIZE_CSS } from '../utils';

const COVER_SIZE = 500;
const MAX_IMAGE_MB = 50; // it is reduced anyway

interface EditModalProps {
  files: Mp3File[];
  bulk: boolean;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

export const EditModal: React.FC<EditModalProps> = ({ files, bulk, onSaved, onClose }) => {
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [isCropping, setIsCropping] = useState(false);
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [croppedImage, setCroppedImage] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | undefined>(undefined);

  const form = useForm<FormValues>({ initialValues: initialValues(bulk ? undefined : files[0]) });

  const showImage = async (image: string) => {
    try {
      setPreview(URL.createObjectURL(await imageToJpeg(image, RENDER_SIZE)));
      setErrors([]);
    } catch (err) {
      console.error(err);
      setOriginalImage(null);
      setErrors(["This image can't be read."]);
    }
  };

  const handleDrop = ([file]: File[]) => {
    const image = URL.createObjectURL(file);
    setOriginalImage(image);
    setCroppedImage(null);
    showImage(image);
  };

  const handleReject = ([{ file }]: FileRejection[]) => {
    setErrors([file.size > MAX_IMAGE_MB * 1024 ** 2
      ? `${file.name} is too big: ${MAX_IMAGE_MB} MB at most.`
      : `${file.name} can't be used: only one JPEG or PNG image.`]);
  };

  // No cropped image: the whole one
  const handleCropped = (image: string | null) => {
    setCroppedImage(image);
    setIsCropping(false);
    showImage((image ?? originalImage)!);
  };

  const handleSave = async (values: FormValues) => {
    setSaving(true);
    setErrors([]);
    const failures: string[] = [];
    try {
      const image = croppedImage ?? originalImage;
      const cover = image
        ? Array.from(new Uint8Array(await (await imageToJpeg(image, COVER_SIZE)).arrayBuffer()))
        : undefined;

      for (const file of files) {
        const changes = { ...(bulk ? bulkChanges(values) : changesTo(file, values)), cover };
        if (Object.values(changes).every(value => value === undefined)) continue;
        try {
          await invoke('update_file', { path: file.path, changes });
        } catch (err) {
          failures.push(`${displayTitle(file)}: ${err}`);
        }
      }
      if (failures.length < files.length) await onSaved();
    } catch (err) {
      failures.push(String(err));
    }

    setSaving(false);
    if (failures.length === 0) onClose();
    else setErrors([bulk ? `Not saved (${failures.length} of ${files.length} songs):` : 'Not saved:', ...failures]);
  };

  return (
    <>
      <Modal opened onClose={onClose} title={bulk ? `Bulk Edit Metadata (${files.length})` : "Edit Metadata"}>
        <form onSubmit={form.onSubmit(handleSave)}>
          {bulk && (
            <Text size="sm" c="dimmed" mb="xs" lineClamp={3}>
              {files.map(displayTitle).join(', ')}. An empty field leaves each song as it is.
            </Text>
          )}
          {!bulk && <TextInput label="Title" placeholder={files[0].name} {...form.getInputProps('title')} />}
          <TextInput label="Artist" {...form.getInputProps('artist')} />
          <TextInput label="Album" {...form.getInputProps('album')} />
          <NumberInput
            label="Year"
            min={1}
            max={9999}
            clampBehavior="strict"
            allowDecimal={false}
            allowNegative={false}
            {...form.getInputProps('year')}
          />

          <Dropzone
            onDrop={handleDrop}
            onReject={handleReject}
            accept={['image/png', 'image/jpeg']}
            maxSize={MAX_IMAGE_MB * 1024 ** 2}
            multiple={false}
            mt="md"
            h={originalImage ? undefined : RENDER_SIZE}
          >
            <Text>Drag cover image here or click to select</Text>
          </Dropzone>

          {originalImage && preview && (
            <Box mt="md" style={{ maxWidth: RENDER_SIZE_CSS, maxHeight: RENDER_SIZE_CSS, margin: 'auto', overflow: "hidden" }}>
              <img
                src={preview}
                alt="Cover preview"
                style={{ border: '1px solid #ccc' }}
                onClick={() => setIsCropping(true)}
              />
              <Text size="sm" mt="xs">Click image to crop</Text>
            </Box>
          )}

          {errors.map((error, index) => <Text key={index} c="red" mt={index === 0 ? 'md' : 0}>{error}</Text>)}
          <Button type="submit" mt="md" loading={saving}>Save Changes</Button>
        </form>
      </Modal>

      <ImageCropModal
        key={originalImage} // a new image starts uncropped
        isCropping={isCropping}
        setIsCropping={setIsCropping}
        originalImage={originalImage}
        onCropped={handleCropped}
      />
    </>
  );
};
