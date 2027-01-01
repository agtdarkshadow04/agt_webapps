import { IMAGE_ALT_MAX } from '@agt/core/lib/uploads';
import { TrashIcon } from '@agt/core/ui/Icons';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { TextField } from '@agt/core/ui/TextField';
import type { Translations } from '../translations';

export interface FormImage { id: string; url: string }

interface ImageFieldProps {
  t: Translations;
  image: FormImage | null;
  /** What it shows; empty without one. */
  alt: string;
  altHelp: string;
  altError?: string;
  /** About the image itself. */
  help?: string;
  error?: string;
  disabled: boolean;
  onChange: (image: FormImage | null, alt: string) => void;
  /** Opens the `ImageDialog`, which is a form itself and so has to be outside this one. */
  onUpload: () => void;
}

/** The image of a question or a category in its form, with its description. */
export function ImageField({ t, image, alt, altHelp, altError, help, error, disabled, onChange, onUpload }: ImageFieldProps) {
  return (
    <div className="image-field">
      {image && (
        <>
          <img src={image.url} alt="" />
          <TextField label={t.imageAlt} help={altHelp} error={altError} lang="en" required disabled={disabled} maxLength={IMAGE_ALT_MAX}
            value={alt} onChange={(event) => onChange(image, event.target.value)} />
        </>
      )}
      <div className="image-field-buttons">
        <button type="button" className="button button-secondary" disabled={disabled} onClick={onUpload}>{t.uploadImage}</button>
        {image && <QuietButton icon={<TrashIcon />} label={t.removeImage} disabled={disabled} onClick={() => onChange(null, '')} />}
      </div>
      {help && <p className="field-help">{help}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
