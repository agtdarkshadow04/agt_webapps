import { formatTranslation } from '@agt/core/lib/translations';
import { SafeImage } from '@agt/core/ui/Markdown';
import type { LogImage } from '../lib/logs';
import type { Translations } from '../translations';

/** A log's images, each with its caption and credit. */
export function LogImages({ t, images }: { t: Translations; images: LogImage[] }) {
  if (images.length === 0) return null;
  return (
    <div className="log-images">
      {images.map((image, index) => (
        <figure key={index}>
          <SafeImage className="log-image" src={image.url} alt={image.caption} fallbackAlt={t.markdownImage} />
          {(image.caption || image.credit) && (
            <figcaption>
              {image.caption}
              {image.credit && <span className="log-credit">{formatTranslation(t.imageCredit, { credit: image.credit })}</span>}
            </figcaption>
          )}
        </figure>
      ))}
    </div>
  );
}
