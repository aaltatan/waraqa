import { Image } from "@tauri-apps/api/image";
import { iconSvg, type IconName } from "./Icon";

const drawn = new Map<string, Promise<Image | undefined>>();

/**
 * An app icon as a picture for a native menu item (Windows menus take bitmaps, not SVG): drawn on a
 * canvas at the screen's scale, in a dark or light ink that matches the system menu theme. Kept per
 * window, so reopening a menu reuses it.
 */
export function menuIcon(name: IconName): Promise<Image | undefined> {
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  const rtl = document.documentElement.dir === "rtl";

  const size = Math.round(16 * window.devicePixelRatio);

  const key = `${name} ${dark} ${rtl} ${size}`;

  let icon = drawn.get(key);

  if (!icon) {
    // No picture is better than no menu.
    icon = draw(iconSvg(name, dark ? "#f2f2f2" : "#1f1f1f", size, rtl), size).catch(() => undefined);

    drawn.set(key, icon);
  }

  return icon;
}

async function draw(svg: string, size: number) {
  const img = new window.Image(size, size);

  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;

  await img.decode();

  const canvas = document.createElement("canvas");

  canvas.width = size;

  canvas.height = size;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("no canvas");
  }

  context.drawImage(img, 0, 0);

  return Image.new(context.getImageData(0, 0, size, size).data.buffer, size, size);
}
