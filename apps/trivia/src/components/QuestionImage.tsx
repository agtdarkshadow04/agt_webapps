import type { Picture } from '../lib/api';

interface QuestionImageProps {
  image: Picture | null;
  /** Smaller, as in the review of the answers. */
  small?: boolean;
  /** Loads at once, and says when the image has loaded or failed to. */
  onShown?: () => void;
}

/** A question's image. Unlike a cover, it is part of the question, so it has its description. */
export function QuestionImage({ image, small = false, onShown }: QuestionImageProps) {
  if (!image) return null;
  return (
    <p className={small ? 'question-image is-small' : 'question-image'}>
      <img src={image.url} alt={image.alt} lang="en" loading={onShown ? 'eager' : 'lazy'} decoding="async"
        // It can be there before React listens.
        ref={(element) => { if (element?.complete) onShown?.(); }} onLoad={onShown} onError={onShown} />
    </p>
  );
}
