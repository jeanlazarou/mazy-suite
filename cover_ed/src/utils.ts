import { Mp3File } from "./types";

export const RENDER_SIZE = 300;
export const RENDER_SIZE_CSS = '300px';

/** The image as a JPEG, reduced to fit in a square of `size` */
export async function imageToJpeg(source: string, size: number): Promise<Blob> {
    const image = document.createElement('img');
    image.src = source;
    await image.decode();

    const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);

    return canvasToJpeg(canvas);
}

export function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('The image could not be converted')),
        'image/jpeg', 0.95
    ));
}

export function toImageUrl(file: Mp3File) : string {
    if (file.cover_art) {
      try {
        let image = file.cover_art.map(c=> String.fromCharCode(c)).join("");
  
        return `data:image/jpeg;base64,${btoa(image)}`;
      } catch (e) {
        console.error("oops error for ", file.path, e);
  
        return "default_cover.svg";
      }
    } else {
      return "default_cover.svg";
    }
  
  }
