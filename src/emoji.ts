import { nameToEmoji } from "gemoji";

export const expandEmojiShortcodes = (text: string) =>
  text.replace(/:([\w+-]+):/g, (shortcode: string, name: string) =>
    Object.hasOwn(nameToEmoji, name) ? nameToEmoji[name] : shortcode,
  );
