import { TitleBar } from './TitleBar';
import { deleteMyImage, listMyImages } from '../lib/imageApi';
import type { ImageUse, MemberImage } from '../lib/imageApi';
import type { CoreTranslations } from '../lib/translations';
import { ImageBrowser } from './ImageBrowser';
import type { ImageListItem } from './ImageBrowser';

interface MyImagesPageProps {
  t: CoreTranslations;
  locale: string;
  offsetMinutes: number;
  /** What a use is or its state, in the reader's language. */
  useLabel: (use: ImageUse) => string;
}

const toItem = (image: MemberImage): ImageListItem => ({
  id: image.id, src: image.url, mimeType: image.mimeType, sizeBytes: image.sizeBytes, width: image.width, height: image.height,
  createdAt: image.createdAt, unusedSince: image.unusedSince, uses: image.uses, useCount: null,
});

/**
 * My images (UPL-5): the member's own uploads, with the uses they may read. They delete an image
 * while it is unused or used only in content they created (`409 image_in_use` otherwise, only the Admin can then),
 * while `uploads.membersManage` is on (`403 member_images_closed` otherwise).
 */
export function MyImagesPage({ t, locale, offsetMinutes, useLabel }: MyImagesPageProps) {
  return (
    <section className="images-page" aria-labelledby="images-title">
      <TitleBar id="images-title" title={t.myImages} />
      <p>{t.myImagesIntro}</p>
      <ImageBrowser t={t} locale={locale} offsetMinutes={offsetMinutes} headingId="images-title"
        load={listMyImages} toItem={toItem} remove={deleteMyImage} linkHref={(url) => url} useLabel={useLabel} empty={t.noImages} />
    </section>
  );
}
