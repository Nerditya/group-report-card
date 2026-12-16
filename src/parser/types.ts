export type MessageKind = 'text' | 'media' | 'deleted';

/** `unknown` = Android "<Media omitted>", which doesn't say what kind of media it was. */
export type MediaType = 'image' | 'video' | 'sticker' | 'audio' | 'gif' | 'document' | 'contact' | 'unknown';

export type DateOrder = 'DMY' | 'MDY';

export interface Message {
  /** Index in `messages`, stable for a given file. Used as the AI message id. */
  id: number;
  /**
   * Wall-clock time as written in the export, encoded as a UTC epoch (ms).
   * Read it back with getUTC*() — the export has no timezone, so never use local getters.
   */
  ts: number;
  author: string;
  /** Message text with invisible characters removed. For media: the caption, if any. Empty for deleted. */
  text: string;
  kind: MessageKind;
  mediaType?: MediaType;
  /** Android appends "<This message was edited>"; we strip it and set this. */
  edited?: boolean;
}

export interface Member {
  /** The name exactly as it appears in the export (the key used in Message.author). */
  name: string;
  isPhone: boolean;
  messageCount: number;
}

export interface ParseResult {
  messages: Message[];
  /** Sorted by messageCount, highest first. */
  members: Member[];
  warnings: string[];
  format: 'android' | 'iphone' | 'unknown';
  dateOrder: DateOrder;
  /** True when nothing in the file settles day/month order. The UI should ask the user, then re-parse with `dateOrder`. */
  dateOrderAmbiguous: boolean;
  /** System lines skipped (encryption notice, "X added Y", ...). */
  systemCount: number;
  /** When the file says "X created group". The chat can't start earlier, so a late start isn't a cut-off export. */
  createdTs: number | null;
}

export interface ParseOptions {
  /** Force day/month order, e.g. after asking the user. */
  dateOrder?: DateOrder;
}
