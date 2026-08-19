import * as React from "react";
import { hasDynamicValueDragData, readDynamicValueDrag } from "./DynamicValueDrag";
import { dynamicImagePlaceholderUrl } from "./emailDocument";
import { DynamicContentDefinition } from "./types";

export interface ImageSourcePickerProps {
  definitions: DynamicContentDefinition[];
  onCancel: () => void;
  onSelect: (selection: { url: string; width?: number; height?: number }) => void;
}

type ImageSourcePage = "upload" | "url";

function isSupportedImageSource(value: string): boolean {
  const text = value.trim();
  return /^https?:\/\//i.test(text) || /^data:image\//i.test(text);
}

export const ImageSourcePicker: React.FC<ImageSourcePickerProps> = ({ definitions, onCancel, onSelect }) => {
  const [page, setPage] = React.useState<ImageSourcePage>("upload");
  const [url, setUrl] = React.useState("");
  const [uploadValue, setUploadValue] = React.useState("");
  const [uploadName, setUploadName] = React.useState("");
  const [error, setError] = React.useState("");
  const [dynamicDragOver, setDynamicDragOver] = React.useState(false);
  const dynamicImages = definitions.filter((definition) => definition.kind === "image");

  const chooseFile = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    setError("");
    setUploadValue("");
    setUploadName("");
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setError("The image could not be read.");
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      if (!value.startsWith("data:image/")) {
        setError("The selected image could not be converted to an email image source.");
        return;
      }
      setUploadName(file.name);
      setUploadValue(value);
    };
    reader.readAsDataURL(file);
  };

  const useUrl = (): void => {
    if (!isSupportedImageSource(url)) {
      setError("Enter an HTTPS image URL or a complete image data URI.");
      return;
    }
    onSelect({ url: url.trim() });
  };

  const handleDynamicDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    const recognized = hasDynamicValueDragData(event.dataTransfer);
    const payload = readDynamicValueDrag(event);
    setDynamicDragOver(false);
    if (!recognized && !payload) return;
    event.preventDefault();
    event.stopPropagation();
    if (!payload) {
      setError("That personalized value could not be read. Drag it again from Personalize.");
      return;
    }

    if (payload.kind !== "image") {
      setError("Drop a personalized Image value here. Other values belong in text or link fields.");
      return;
    }

    const definition = dynamicImages.find((item) => item.key.toLocaleLowerCase() === payload.key.toLocaleLowerCase());
    if (!definition) {
      setError("That image value is no longer available. Configure it again and retry.");
      return;
    }

    onSelect({
      url: dynamicImagePlaceholderUrl(definition),
      width: 720,
      height: 300,
    });
  };

  return (
    <div className="landen-email-dialog-backdrop landen-image-picker-backdrop" role="presentation">
      <section className="landen-email-dialog landen-image-picker" role="dialog" aria-labelledby="landen-image-picker-title">
        <div className="landen-email-dialog__header">
          <div>
            <h2 id="landen-image-picker-title">Add an image</h2>
            <p className="landen-image-picker__subtitle">Use a personalized image from the right, or add a one-off static image.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onCancel}>×</button>
        </div>

        <div
          className={`landen-image-picker__dynamic-drop${dynamicDragOver ? " is-dragover" : ""}`}
          onDragEnter={(event) => {
            if (hasDynamicValueDragData(event.dataTransfer)) {
              event.preventDefault();
              setDynamicDragOver(true);
              setError("");
            }
          }}
          onDragOver={(event) => {
            if (hasDynamicValueDragData(event.dataTransfer)) {
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
              setDynamicDragOver(true);
            }
          }}
          onDragLeave={(event) => {
            const related = event.relatedTarget;
            if (!(related instanceof Node) || !event.currentTarget.contains(related)) setDynamicDragOver(false);
          }}
          onDrop={handleDynamicDrop}
        >
          <span className="landen-image-picker__dynamic-drop-icon" aria-hidden="true">▧</span>
          <div>
            <strong>Drop a personalized image here</strong>
            <p>Drag an Image from Personalize on the right. Configure it once, then reuse it anywhere in the email.</p>
            {dynamicImages.length === 0 && <small>No image field is configured yet. Add one through Personalize → Set up values → Field from record.</small>}
          </div>
        </div>

        <div className="landen-image-picker__or"><span>Or add a static image</span></div>

        <nav className="landen-image-picker__tabs" aria-label="Static image source choices">
          <button type="button" className={page === "upload" ? "active" : ""} onClick={() => { setPage("upload"); setError(""); }}>Upload</button>
          <button type="button" className={page === "url" ? "active" : ""} onClick={() => { setPage("url"); setError(""); }}>From URL</button>
        </nav>

        <div className="landen-image-picker__body">
          {page === "upload" && (
            <div className="landen-image-picker__upload">
              <label className="landen-image-upload-target">
                <strong>Upload an image</strong>
                <span>Choose an image from your computer.</span>
                <input type="file" accept="image/*" onChange={chooseFile} />
              </label>
              {uploadValue && (
                <div className="landen-image-picker__preview">
                  <img src={uploadValue} alt="Uploaded preview" />
                  <div><strong>{uploadName}</strong><small>This image will be stored with the email design.</small></div>
                </div>
              )}
              <div className="landen-email-dialog__footer">
                <button className="landen-email-primary-button" type="button" disabled={!uploadValue} onClick={() => uploadValue && onSelect({ url: uploadValue })}>Use image</button>
                <button type="button" onClick={onCancel}>Cancel</button>
              </div>
            </div>
          )}

          {page === "url" && (
            <div className="landen-image-picker__url">
              <label><span>Image URL</span><input type="text" autoFocus value={url} placeholder="https://..." onChange={(event) => { setUrl(event.target.value); setError(""); }} /><small>Paste a public HTTPS image URL. Advanced data-image sources are also supported.</small></label>
              {isSupportedImageSource(url) && <div className="landen-image-picker__preview"><img src={url.trim()} alt="Image source preview" /></div>}
              <div className="landen-email-dialog__footer"><button className="landen-email-primary-button" type="button" onClick={useUrl}>Use image</button><button type="button" onClick={onCancel}>Cancel</button></div>
            </div>
          )}

          {error && <p className="landen-email-dialog__error" role="alert">{error}</p>}
        </div>
      </section>
    </div>
  );
};
