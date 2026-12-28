import { useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import { uploadImage } from '@agt/core/lib/imageApi';
import { formatTranslation } from '@agt/core/lib/translations';
import { UPLOAD_ACCEPT, formatBytes } from '@agt/core/lib/uploads';
import { Dialog } from '@agt/core/ui/Dialog';
import { CoverImageIcon } from '@agt/core/ui/Icons';
import { SafeImage } from '@agt/core/ui/Markdown';
import { THUMBNAIL, imagesIn, thumbnailArea } from '../lib/thumbnails';
import type { Translations } from '../translations';

export const THUMBNAIL_DIALOG = 'thumbnail-dialog';

interface ThumbnailDialogProps {
  t: Translations;
  locale: string;
  /** The address of the thumbnail, or null. */
  value: string | null;
  /** The article's text, whose images are there to choose from. */
  text: string;
  maxImageBytes: number;
  onChange: (value: string | null) => void;
  onClose: () => void;
}

/** The image of an article's card: one that its text shows, or another that the browser cuts to size and uploads. */
export function ThumbnailDialog({ t, locale, value, text, maxImageBytes, onChange, onClose }: ThumbnailDialogProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const images = imagesIn(text);

  function choose(url: string | null) {
    setFailure('');
    setNotice(url ? t.thumbnailSet : t.thumbnailRemoved);
    onChange(url);
  }

  async function upload(file: File) {
    setFailure('');
    setNotice('');
    setBusy(true);
    try {
      const image = await cutToSize(file);
      if (!image) setFailure(t.unreadableImage);
      else choose((await uploadImage(image)).url);
    } catch (error) {
      setFailure(error instanceof ApiError && error.status === 413
        ? formatTranslation(t.imageTooLarge, { max: formatBytes(maxImageBytes, locale) }) : errorText(error, t));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    // It stays open while an image uploads, so that the answer still finds the form.
    <Dialog t={t} id={THUMBNAIL_DIALOG} title={t.thumbnail} icon={<CoverImageIcon />} size="small" onClose={onClose} busy={busy}>
      <div className="form-stack">
        <p className="field-help">{t.thumbnailHelp}</p>
        {value ? <SafeImage key={value} className="thumbnail" src={value} alt={t.thumbnail} fallbackAlt={t.thumbnail} /> : <p>{t.noThumbnail}</p>}
        <div role="status">{busy ? <p className="loading-note">{t.uploadingThumbnail}</p> : notice && <p className="success-note">{notice}</p>}</div>
        {failure && <p className="error-note" role="alert">{failure}</p>}
        <div className="thumbnail-actions">
          <button className="button button-secondary" type="button" disabled={busy} onClick={() => input.current?.click()}>{t.uploadThumbnail}</button>
          {value && <button className="button button-secondary" type="button" disabled={busy} onClick={() => choose(null)}>{t.removeThumbnail}</button>}
          <input ref={input} type="file" accept={UPLOAD_ACCEPT} hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
        </div>
        <section aria-labelledby="text-images">
          <h3 id="text-images">{t.imagesOfText}</h3>
          {images.length === 0 && <p className="field-help">{t.noImagesInText}</p>}
          <ul className="thumbnail-choices">
            {images.map(({ id, url, alt }, index) => (
              <li key={id}>
                <button type="button" disabled={busy} aria-pressed={url === value} onClick={() => choose(url)}>
                  <SafeImage className="thumbnail" src={url} fallbackAlt="" />
                  <span>{alt || formatTranslation(t.imageNumber, { number: index + 1 })}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}

/** The centre of an image in a thumbnail's size, as WebP, or as PNG where the browser can't write that. Null if it can't read the file. */
async function cutToSize(file: File): Promise<File | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  const area = thumbnailArea(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = THUMBNAIL.width;
  canvas.height = THUMBNAIL.height;
  const context = canvas.getContext('2d');
  if (context) {
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, area.x, area.y, area.width, area.height, 0, 0, THUMBNAIL.width, THUMBNAIL.height);
  }
  bitmap.close();
  const blob = context && await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/webp', 0.85); });
  return blob && new File([blob], blob.type === 'image/webp' ? 'thumbnail.webp' : 'thumbnail.png', { type: blob.type });
}
