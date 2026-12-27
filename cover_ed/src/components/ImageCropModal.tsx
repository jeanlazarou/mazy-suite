import React, { useState, useRef } from 'react';
import { Modal, Button, Group } from '@mantine/core';
import ReactCrop, { Crop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { canvasToJpeg } from '../utils';

interface ImageCropModalProps {
  isCropping: boolean;
  setIsCropping: (cropping: boolean) => void;
  originalImage: string | null;
  onCropped: (url: string | null) => void; // null: the whole image
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  isCropping,
  setIsCropping,
  originalImage,
  onCropped,
}) => {
  const imageElement = useRef<HTMLImageElement>(null);
  const [crop, setCrop] = useState<Crop>({ unit: '%', width: 100, height: 100, x: 0, y: 0 });
  const [completedCrop, setCompletedCrop] = useState<Crop | null>(null);

  const applyCrop = async () => {
    const image = imageElement.current;
    if (!image) return;

    // The frame wasn't moved, or was reduced to nothing
    if (!completedCrop?.width || !completedCrop.height) {
      onCropped(null);
      return;
    }

    const scale = image.naturalWidth / image.width;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(completedCrop.width * scale));
    canvas.height = Math.max(1, Math.round(completedCrop.height * scale));
    canvas.getContext('2d')!.drawImage(
      image,
      completedCrop.x * scale,
      completedCrop.y * scale,
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height
    );
    onCropped(URL.createObjectURL(await canvasToJpeg(canvas)));
  };

  return (
    <Modal opened={isCropping} onClose={() => setIsCropping(false)} title="Crop Image" size="lg">
      {originalImage && (
        <>
          <ReactCrop
            crop={crop}
            onChange={(c) => setCrop(c)}
            onComplete={(c) => setCompletedCrop(c)}
          >
            <img src={originalImage} alt="Original" ref={imageElement}/>
          </ReactCrop>

          <Group>
            <Button onClick={applyCrop} mt="md">Apply Crop</Button>
            <Button onClick={() => setIsCropping(false)} mt="md" ml="md">Cancel</Button>
          </Group>
        </>
      )}
    </Modal>
  );
};
