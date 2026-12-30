import { useEffect, useRef, useState } from "react";
import { NodeSelection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import {
  compressImage,
  IMAGE_QUALITIES,
  IMAGE_SIZES,
  imageBytes,
  MAX_IMAGE_BYTES,
  useImageFile,
} from "../../editor/image";
import { useT } from "../settings/settings";

type Size = keyof typeof IMAGE_SIZES;

type Quality = keyof typeof IMAGE_QUALITIES;

const SIZES = Object.keys(IMAGE_SIZES) as Size[];

const QUALITIES = Object.keys(IMAGE_QUALITIES) as Quality[];

/** Size and quality of a picked, pasted or dropped picture, before it goes into the note. */
export function ImageDialog({ editor }: { editor: Editor }) {
  const file = useImageFile((s) => s.file);

  if (!file) {
    return null;
  }

  const insert = (src: string) => {
    const { selection } = editor.state;

    // A selected picture (a click just below one selects it) stays: the new one goes after it.
    const at = selection instanceof NodeSelection ? selection.to : { from: selection.from, to: selection.to };

    editor
      .chain()
      .focus()
      .insertContentAt(at, { type: "image", attrs: { src, alt: file.name } })
      .run();
  };

  return (
    <ImageForm
      key={`${file.name}${file.lastModified}${file.size}`}
      file={file}
      used={imageBytes(editor.state.doc)}
      onInsert={insert}
      onClose={() => useImageFile.setState({ file: null })}
    />
  );
}

type FormProps = {
  file: File;
  /** What the note's pictures already take (see imageBytes). */
  used: number;
  onInsert: (src: string) => void;
  /** Also called after onInsert. */
  onClose: () => void;
};

export function ImageForm({ file, used, onInsert, onClose }: FormProps) {
  const t = useT();

  const dialog = useRef<HTMLDialogElement>(null);

  const [size, setSize] = useState<Size>("medium");

  const [quality, setQuality] = useState<Quality>("medium");

  const [image, setImage] = useState<Awaited<ReturnType<typeof compressImage>> | null>(null);

  const [failed, setFailed] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let stale = false;

    compressImage(file, IMAGE_SIZES[size], IMAGE_QUALITIES[quality]).then(
      (result) => {
        if (!stale) {
          setImage(result);

          setFailed(false);
        }
      },
      () => {
        if (!stale) {
          setImage(null);

          setFailed(true);
        }
      },
    );

    return () => {
      stale = true;
    };
  }, [file, size, quality]);

  const tooBig = image !== null && used + image.src.length > MAX_IMAGE_BYTES;

  const close = () => dialog.current?.close();

  const insert = () => {
    if (image) {
      onInsert(image.src);
    }
  };

  const select = "min-w-0 rounded border border-gray-300 bg-white px-1 py-1 text-sm";

  return (
    <dialog
      ref={dialog}
      aria-labelledby="image-title"
      className="m-auto w-[min(22rem,calc(100vw-1rem))] rounded-lg bg-white p-0 text-start text-gray-900 shadow-xl backdrop:bg-black/40"
      onClick={(e) => e.target === e.currentTarget && close()}
      onClose={onClose}
    >
      <form method="dialog" onSubmit={insert}>
        <div className="space-y-2 p-3">
          <h2 id="image-title" className="text-sm font-semibold">
            {t("image.title")}
          </h2>

          {image && (
            <img src={image.src} alt="" className="mx-auto max-h-[min(10rem,20vh)] max-w-full rounded object-contain" />
          )}

          <div className="flex flex-wrap gap-2">
            <label className="flex min-w-0 flex-1 flex-col text-xs">
              {t("image.size")}

              <select autoFocus value={size} onChange={(e) => setSize(e.target.value as Size)} className={select}>
                {SIZES.map((s) => (
                  <option key={s} value={s}>
                    {t(`image.size.${s}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex min-w-0 flex-1 flex-col text-xs">
              {t("image.quality")}

              <select value={quality} onChange={(e) => setQuality(e.target.value as Quality)} className={select}>
                {QUALITIES.map((q) => (
                  <option key={q} value={q}>
                    {t(`image.quality.${q}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Always in view: a small note's window cuts the rest off. */}
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-gray-50 px-3 py-2">
          {image && (
            <p className="w-full text-xs text-gray-500">
              <bdi>
                {image.width} × {image.height}
              </bdi>
              {" · "}
              {t("image.kb", { value: Math.ceil(image.src.length / 1000) })}
            </p>
          )}

          <p role="alert" className="w-full text-xs text-red-700 empty:hidden">
            {failed ? t("image.failed") : tooBig ? t("image.tooBig") : ""}
          </p>

          <button type="button" className="rounded px-3 py-1 text-sm hover:bg-gray-200" onClick={close}>
            {t("confirm.cancel")}
          </button>

          <button
            type="submit"
            disabled={!image || tooBig}
            className="rounded bg-accent px-3 py-1 text-sm font-medium text-on-accent hover:bg-accent/85 disabled:opacity-40"
          >
            {t("image.insert")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
